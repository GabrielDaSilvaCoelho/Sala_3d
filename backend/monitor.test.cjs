const {test}=require('node:test'),assert=require('node:assert/strict'),http=require('node:http');
const {once}=require('node:events');
const crypto=require('node:crypto');
const sal='0123456789abcdef0123456789abcdef';
const senhaTeste='senha-ficticia-de-teste';
const configTeste=e=>configurar({...e,LOGIN_USUARIO:'teste',LOGIN_SENHA_HASH:'scrypt$'+sal+'$'+crypto.scryptSync(senhaTeste,sal,64).toString('hex')});
async function cliente(base){const r=await fetch(base+'/api/login',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({usuario:'teste',senha:senhaTeste})});assert.equal(r.status,200);const cookie=r.headers.get('set-cookie').split(';')[0];return (rota,opcoes={})=>fetch(base+rota,{...opcoes,headers:{...opcoes.headers,Cookie:cookie}});}
const {periodos,csv,consultas,pontos}=require('./influx.cjs');
const {configurar,criarServidor}=require('./servidor.cjs');
async function ouvir(s){s.listen(0,'127.0.0.1');await once(s,'listening');return `http://127.0.0.1:${s.address().port}`;}
async function fechar(s){s.closeAllConnections();await new Promise(r=>s.close(r));}
test('CSV com múltiplas tabelas, aspas e campos ausentes não fabrica zero',()=>{
 const r=csv('#datatype,string,long,dateTime:RFC3339,string,double\r\n,result,table,_time,_field,_value\r\n,,0,2026-12-01T12:00:00Z,temperatura,25.5\r\n\r\n,result,table,_time,_field,_value\r\n,,1,2026-12-01T12:00:00Z,umidade,\r\n,,1,2026-12-01T12:01:00Z,umidade,"45.5"\r\n');
 const d=pontos(r,configurar());assert.equal(d.temperatura[0].valor,25.5);assert.equal(d.umidade.length,1);assert.equal(d.umidade[0].valor,45.5);
 assert.throws(()=>csv(',error,reference\n,query failed,abc'));
});
test('consultas usam id do TRD1003 e somente temperatura e umidade',()=>{
 const c=configurar(),q=consultas(c,'24h');
 assert.match(q.historico,/r\["id"\] == "TRD1003"/);assert.match(q.historico,/bucket: "App Android"/);assert.match(q.historico,/every: 1m/);assert.match(q.atual,/last\(\)/);assert.doesNotMatch(q.atual,/aggregateWindow/);
 const estranho=consultas({...c,sensor:'a" or true or "'},'24h');assert.ok(estranho.historico.includes(JSON.stringify('a" or true or "')));
});
test('API consulta Influx por leitura, diferencia último valor e média, e não expõe token',async()=>{
 const recebidas=[];const t=new Date(Date.now()-30000).toISOString(),antigo=new Date(Date.now()-7200000).toISOString();
 const influx=http.createServer(async(req,res)=>{
  let texto='';for await(const p of req)texto+=p;const body=JSON.parse(texto);recebidas.push({url:req.url,metodo:req.method,auth:req.headers.authorization,query:body.query});
  res.setHeader('Content-Type','text/csv');
  const atual=body.query.includes('last()');
  res.end(',result,table,_time,_field,_value\n,,0,'+t+',temperatura,'+(atual?'26.8':'24.1')+'\n,,1,'+(atual?antigo:t)+',umidade,43.2\n');
 });
 const url=await ouvir(influx),config=configTeste({INFLUX_URL:url,INFLUX_TOKEN:'Token segredo-ficticio'}),app=criarServidor(config),base=await ouvir(app);
 try{
  const consulta=await cliente(base);
  const r=await consulta('/api/painel?periodo=24h');assert.equal(r.status,200);const d=await r.json();assert.equal(d.atual.temperatura.valor,26.8);assert.equal(d.historico.temperatura[0].valor,24.1);assert.equal(d.atual.umidade.atrasado,true);assert.equal(d.atual.temperatura.atrasado,false);
  assert.equal(recebidas.length,2);assert(recebidas.every(r=>r.metodo==='POST'&&r.url.startsWith('/api/v2/query?org=')&&r.auth==='Token segredo-ficticio'));assert(!JSON.stringify(d).includes('segredo-ficticio'));
  assert.equal((await consulta('/api/painel?periodo=qualquer')).status,400);assert.equal((await consulta('/api/painel',{method:'POST'})).status,405);assert.equal((await consulta('/.env')).status,404);assert.equal((await consulta('/')).status,200);
 }finally{await fechar(app);await fechar(influx);}
});
test('falha de autenticação e configuração ausente são explicadas sem vazamento',async()=>{
 const influx=http.createServer((req,res)=>{res.writeHead(401);res.end('segredo-ficticio-nao-exibir');});
 const url=await ouvir(influx),app=criarServidor(configTeste({INFLUX_URL:url,INFLUX_TOKEN:'segredo-ficticio'})),sem=criarServidor(configTeste()),base=await ouvir(app),baseSem=await ouvir(sem);
 try{const consulta=await cliente(base),consultaSem=await cliente(baseSem);const r=await consulta('/api/painel');assert.equal(r.status,502);const d=await r.json();assert.match(d.erro,/token/);assert(!JSON.stringify(d).includes('segredo-ficticio'));assert.equal((await consultaSem('/api/painel')).status,503);}
 finally{await fechar(app);await fechar(sem);await fechar(influx);}
});

test('login protege dados, verifica origem, renova cookie e revoga sessão ao sair',async()=>{
 const app=criarServidor(configTeste({COOKIE_SEGURO:'true'})),base=await ouvir(app);
 const login=(dados,origem=base)=>fetch(base+'/api/login',{method:'POST',headers:{Origin:origem,'Content-Type':'application/json'},body:JSON.stringify(dados)});
 try{
  assert.equal((await fetch(base,{redirect:'manual'})).headers.get('location'),'/login');
  assert.equal((await fetch(base+'/api/painel')).status,401);
  assert.equal((await fetch(base+'/app.js',{redirect:'manual'})).status,302);
  assert.equal((await fetch(base+'/login')).status,200);
  assert.equal((await login({usuario:'teste',senha:senhaTeste},'https://outro.local')).status,403);
  assert.equal((await login({usuario:'teste',senha:'errada'})).status,401);
  const r=await login({usuario:'teste',senha:senhaTeste});assert.equal(r.status,200);
  const set=r.headers.get('set-cookie');assert.match(set,/HttpOnly/);assert.match(set,/SameSite=Strict/);assert.match(set,/Secure/);
  const cookie=set.split(';')[0];assert(!cookie.includes(senhaTeste));assert.equal((await fetch(base+'/api/sessao',{headers:{Cookie:cookie}})).status,200);
  assert.equal((await fetch(base+'/backend/login.config.json',{headers:{Cookie:cookie}})).status,404);
  assert.equal((await fetch(base+'/api/logout',{method:'POST',headers:{Cookie:cookie,Origin:'https://outro.local'}})).status,403);
  assert.equal((await fetch(base+'/api/logout',{method:'POST',headers:{Cookie:cookie,Origin:base}})).status,200);
  assert.equal((await fetch(base+'/api/sessao',{headers:{Cookie:cookie}})).status,401);
 }finally{await fechar(app);}
});
test('tentativas incorretas de login têm limite',async()=>{
 const app=criarServidor(configTeste()),base=await ouvir(app);
 try{for(let i=0;i<5;i++){const r=await fetch(base+'/api/login',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({usuario:'teste',senha:'incorreta'})});assert.equal(r.status,401);}assert.equal((await fetch(base+'/api/login',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({usuario:'teste',senha:senhaTeste})})).status,429);}
 finally{await fechar(app);}
});

test('todos os períodos mantêm intervalo de um minuto sem alterar o alcance',()=>{
 const c=configurar();for(const periodo of ['1h','6h','24h','7d','30d']){
  const q=consultas(c,periodo);assert(q.historico.includes('range(start: -'+periodo+')'));
  assert.match(q.historico,/aggregateWindow\(every: 1m, fn: mean, createEmpty: false\)/);
  assert.equal(periodos[periodo].segundos,60);assert.match(q.atual,/range\(start: -30d\)/);
 }
});

test('portal usa a sessão da Sala 3D para páginas, API e redirecionamentos', async () => {
  const portal = http.createServer((req, res) => {
    if (req.url === '/api/dashboards') {
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ dashboards: [], recebeuCookie: !!req.headers.cookie }));
    }
    if (req.url === '/inicio') {
      res.writeHead(302, { Location: '/' });
      return res.end();
    }
    res.setHeader('Content-Type', 'text/html');
    res.end('<script src="/portal.js"></script>');
  });
  const app = criarServidor(configTeste({ OEE_PORTAL_URL: await ouvir(portal) }));
  const base = await ouvir(app);
  try {
    assert.equal((await fetch(base + '/dashboards/', { redirect: 'manual' })).headers.get('location'), '/login');
    assert.equal((await fetch(base + '/dashboards/api/dashboards')).status, 401);
    const consultar = await cliente(base);
    assert.ok((await (await consultar('/dashboards/')).text()).includes('src="/dashboards/portal.js"'));
    assert.deepEqual(await (await consultar('/dashboards/api/dashboards')).json(), { dashboards: [], recebeuCookie: false });
    assert.equal((await consultar('/dashboards/inicio', { redirect: 'manual' })).headers.get('location'), '/dashboards/');
    await consultar('/api/logout', { method: 'POST', headers: { Origin: base } });
    assert.equal((await consultar('/dashboards/api/dashboards')).status, 401);
  } finally {
    await fechar(app);
    await fechar(portal);
  }
});
