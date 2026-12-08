const crypto=require('node:crypto');
const {promisify}=require('node:util');
const scrypt=promisify(crypto.scrypt);
const padrao=require('./login.config.json');
const COOKIE='triade_sessao';
function configurarLogin(e={}){
 const usuario=e.LOGIN_USUARIO||padrao.usuario,senhaHash=e.LOGIN_SENHA_HASH||padrao.senhaHash;
 if(!usuario||!/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/.test(senhaHash))throw Error('Configuração do login inválida. Confira LOGIN_USUARIO e LOGIN_SENHA_HASH.');
 return {usuario,senhaHash,cookieSeguro:e.COOKIE_SEGURO==='true'};
}
function autenticar(config){
 const sessoes=new Map(),tentativas=new Map(),duracao=8*60*60*1000;
 const hash=s=>crypto.createHash('sha256').update(String(s)).digest();
 const igual=(a,b)=>crypto.timingSafeEqual(hash(a),hash(b));
 function limpar(){const agora=Date.now();for(const [k,s]of sessoes)if(s.ate<=agora)sessoes.delete(k);for(const [k,t]of tentativas)if(t.ate<=agora)tentativas.delete(k);}
 function token(req){const cookie=(req.headers.cookie||'').split(';').map(c=>c.trim()).find(c=>c.startsWith(COOKIE+'='));return cookie?.slice(COOKIE.length+1)||'';}
 function sessao(req){limpar();const t=token(req);if(!/^[a-f0-9]{64}$/.test(t))return null;return sessoes.get(hash(t).toString('hex'))||null;}
 function origem(req){try{const o=new URL(req.headers.origin);return ['http:','https:'].includes(o.protocol)&&o.host===req.headers.host;}catch{return false;}}
 function seguro(req){const local=['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress);return config.cookieSeguro||!!req.socket.encrypted||(local&&req.headers['x-forwarded-proto']==='https');}
 function cookie(req,res,valor,idade){res.setHeader('Set-Cookie',`${COOKIE}=${valor}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${idade}${seguro(req)?'; Secure':''}`);}
 async function corpo(req){if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))throw Error('tipo');let texto='';for await(const parte of req){texto+=parte;if(Buffer.byteLength(texto)>4096)throw Error('tamanho');}return JSON.parse(texto);}
 async function rota(req,res,url,json){
  if(!['/api/login','/api/logout','/api/sessao'].includes(url.pathname))return false;
  if(url.pathname==='/api/sessao'){if(req.method!=='GET'){json(405,{erro:'Método não permitido.'});return true;}json(sessao(req)?200:401,{autenticado:!!sessao(req)});return true;}
  if(req.method!=='POST'){json(405,{erro:'Método não permitido.'});return true;}
  if(!origem(req)){json(403,{erro:'Origem da solicitação inválida.'});return true;}
  if(url.pathname==='/api/logout'){sessoes.delete(hash(token(req)).toString('hex'));cookie(req,res,'',0);json(200,{ok:true});return true;}
  limpar();const chave=req.socket.remoteAddress||'local';let tentativa=tentativas.get(chave);
  if(tentativa?.falhas>=5||tentativa?.emCurso||sessoes.size>=10000){json(429,{erro:'Muitas tentativas. Aguarde alguns minutos e tente novamente.'});return true;}
  if(!tentativa){tentativa={falhas:0,ate:Date.now()+15*60*1000,emCurso:false};tentativas.set(chave,tentativa);}
  tentativa.emCurso=true;
  try{
   let dados;try{dados=await corpo(req);}catch{json(400,{erro:'Informe usuário e senha.'});return true;}
   if(typeof dados.usuario!=='string'||typeof dados.senha!=='string'||dados.usuario.length>120||dados.senha.length>256){json(400,{erro:'Informe usuário e senha.'});return true;}
   const [,sal,esperado]=config.senhaHash.split('$');const derivada=await scrypt(dados.senha,sal,64);
   const senhaCorreta=crypto.timingSafeEqual(derivada,Buffer.from(esperado,'hex'));
   if(!igual(dados.usuario,config.usuario)||!senhaCorreta){tentativa.falhas++;json(401,{erro:'Usuário ou senha incorretos.'});return true;}
   tentativas.delete(chave);sessoes.delete(hash(token(req)).toString('hex'));
   const t=crypto.randomBytes(32).toString('hex');sessoes.set(hash(t).toString('hex'),{ate:Date.now()+duracao});cookie(req,res,t,duracao/1000);json(200,{ok:true});
  }finally{tentativa.emCurso=false;}
  return true;
 }
 return {sessao,rota};
}
module.exports={configurarLogin,autenticar};
