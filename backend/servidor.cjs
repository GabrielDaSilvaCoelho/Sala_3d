const http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path');
const {periodos,painel}=require('./influx.cjs');
const {configurarLogin,autenticar}=require('./autenticacao.cjs');
const {proxy,prefixarOee,prefixarPortal}=require('./proxy.cjs');
function enderecoInterno(valor,nome){
 const url=new URL(valor);
 if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)throw Error(`${nome} deve ser um endereço HTTP ou HTTPS sem senha nem parâmetros.`);
 url.pathname=url.pathname.replace(/\/$/,'')+'/';
 return url;
}
function configurar(e={}){
 const url=new URL(e.INFLUX_URL||'http://127.0.0.1:8086');
 if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)throw Error('INFLUX_URL deve ser um endereço HTTP ou HTTPS sem senha nem parâmetros.');
 url.pathname=url.pathname.replace(/\/$/,'')+'/';
 const inteiro=(v,padrao,min,max)=>{const n=Number(v||padrao);if(!Number.isInteger(n)||n<min||n>max)throw Error('Confira os valores numéricos de porta e intervalos no .env.');return n;};
 const limite=e.UMIDADE_MAXIMA?.trim()?Number(e.UMIDADE_MAXIMA):null;
 if(limite!==null&&(!Number.isFinite(limite)||limite<0||limite>100))throw Error('UMIDADE_MAXIMA deve ficar vazia ou conter um número de 0 a 100.');
 const grafanaPublico=e.GRAFANA_PUBLIC_URL?.trim()?enderecoInterno(e.GRAFANA_PUBLIC_URL.trim(),'GRAFANA_PUBLIC_URL'):null;
 return {login:configurarLogin(e),url:url.href,token:(e.INFLUX_TOKEN||'').trim().replace(/^Token\s+/i,''),org:e.INFLUX_ORG||'7c2e38a0421b1055',bucket:e.INFLUX_BUCKET||'App Android',medicao:e.INFLUX_MEASUREMENT||'telemetria',tag:e.SENSOR_TAG||'id',sensor:e.SENSOR_ID||'TRD1003',temperatura:e.TEMPERATURE_FIELD||'temperatura',umidade:e.HUMIDITY_FIELD||'umidade',sala:e.SALA_NOME||'Sala de impressão 3D',porta:inteiro(e.PORT,8092,1,65535),host:e.HOST||'127.0.0.1',atualizacao:inteiro(e.ATUALIZACAO_SEGUNDOS,15,5,3600),atraso:inteiro(e.LEITURA_ATRASADA_SEGUNDOS,600,10,86400),limite, oeeUrl:enderecoInterno(e.OEE_BACKEND_URL||'http://127.0.0.1:8080','OEE_BACKEND_URL'),portalUrl:enderecoInterno(e.OEE_PORTAL_URL||'http://127.0.0.1:8090','OEE_PORTAL_URL'),grafanaOrigin:grafanaPublico?.origin||null};
}
function criarServidor(c){
 const arquivos=new Map([['/',['index.html','text/html; charset=utf-8']],['/app.js',['app.js','application/javascript; charset=utf-8']],['/estilo.css',['estilo.css','text/css; charset=utf-8']],['/logo.png',['logo.png','image/png']],['/login',['login.html','text/html; charset=utf-8']],['/login.js',['login.js','application/javascript; charset=utf-8']]]);
 const cache=new Map(),auth=autenticar(c.login);
 const publico={sensor:c.sensor,sala:c.sala,atualizacao:c.atualizacao,atraso:c.atraso,limite:c.limite};
 return http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Content-Security-Policy',`default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; frame-src 'self' ${c.grafanaOrigin||''}; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`);res.setHeader('Referrer-Policy','same-origin');res.setHeader('X-Frame-Options','DENY');
  const json=(status,dados)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(dados));};
  try{
   const rota=new URL(req.url,'http://monitor.local');
   if(await auth.rota(req,res,rota,json))return;
   const publica=['/login','/login.js','/estilo.css','/logo.png'].includes(rota.pathname);
   if(!publica&&!auth.sessao(req)){
    if(['/api/','/oee/api/','/dashboards/api/'].some(prefixo=>rota.pathname.startsWith(prefixo)))json(401,{erro:'Entre para acessar o monitor.'});
    else{res.writeHead(302,{Location:'/login'});res.end();}return;
   }
   if(rota.pathname==='/oee'||rota.pathname==='/dashboards'){
    res.writeHead(302,{Location:`${rota.pathname}/`});res.end();return;
   }
   if(rota.pathname.startsWith('/oee/')){
    if(!['GET','HEAD','POST','PUT'].includes(req.method)){res.writeHead(405,{Allow:'GET, HEAD, POST, PUT'});res.end();return;}
    await proxy(req,res,c.oeeUrl,'/oee',prefixarOee);return;
   }
   if(rota.pathname.startsWith('/dashboards/')){
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{Allow:'GET, HEAD'});res.end();return;}
    await proxy(req,res,c.portalUrl,'/dashboards',prefixarPortal);return;
   }
   if(req.method!=='GET'){res.writeHead(405,{Allow:'GET'});res.end();return;}
   if(rota.pathname==='/api/painel'){
    const p=rota.searchParams.get('periodo')||'24h';
    if(!Object.hasOwn(periodos,p)){json(400,{erro:'Período inválido.'});return;}
    if(!c.token){json(503,{erro:'Preencha INFLUX_TOKEN no .env deste projeto com um token de leitura do bucket App Android e reinicie o monitor.',config:publico});return;}
    let entrada=cache.get(p);
    if(!entrada||Date.now()-entrada.criado>8000){entrada={criado:Date.now()};entrada.promise=painel(c,p).catch(e=>{if(cache.get(p)===entrada)cache.delete(p);throw e;});cache.set(p,entrada);}
    try{json(200,{...await entrada.promise,config:publico});}catch(e){json(502,{erro:e.message,config:publico});}return;
   }
   const arquivo=arquivos.get(rota.pathname);
   if(!arquivo){json(404,{erro:'Página não encontrada.'});return;}
   const conteudo=await fs.readFile(path.join(__dirname,'../frontend',arquivo[0]));
   res.writeHead(200,{'Content-Type':arquivo[1]});res.end(conteudo);
  }catch{if(!res.headersSent)json(500,{erro:'Não foi possível atender a solicitação.'});else res.end();}
 });
}
module.exports={configurar,criarServidor};
