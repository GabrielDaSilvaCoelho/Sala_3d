// Intervalo único: o seletor altera apenas o alcance da consulta.
const periodos=Object.fromEntries(['1h','6h','24h','7d','30d'].map(p=>[p,{janela:'1m',segundos:60}]));
function csv(texto) {
 const linhas=[];let linha=[],campo='',aspas=false;
 for(let i=0;i<texto.length;i++){
  const c=texto[i];
  if(c==='"'){if(aspas&&texto[i+1]==='"'){campo+='"';i++;}else aspas=!aspas;}
  else if(c===','&&!aspas){linha.push(campo);campo='';}
  else if((c==='\n'||c==='\r')&&!aspas){if(c==='\r'&&texto[i+1]==='\n')i++;linha.push(campo);linhas.push(linha);linha=[];campo='';}
  else campo+=c;
 }
 if(aspas)throw Error('Resposta CSV incompleta do InfluxDB.');
 if(campo||linha.length){linha.push(campo);linhas.push(linha);}
 let cabecalho=[];const registros=[];
 for(const l of linhas){
  if(!l.some(Boolean)||l[0]?.replace(/^\uFEFF/,'').startsWith('#'))continue;
  if(l.includes('_time')&&l.includes('_value')){cabecalho=l;continue;}
  if(l.includes('error')&&l.includes('reference'))throw Error('O InfluxDB não conseguiu executar a consulta. Confira os campos e seus tipos.');
  if(cabecalho.length)registros.push(Object.fromEntries(cabecalho.map((chave,i)=>[chave,l[i]??''])));
 }
 return registros;
}
function consultas(c,p) {
 const filtro=`from(bucket: ${JSON.stringify(c.bucket)})\n |> range(start: -${p})\n |> filter(fn: (r) => r._measurement == ${JSON.stringify(c.medicao)} and r[${JSON.stringify(c.tag)}] == ${JSON.stringify(c.sensor)} and (r._field == ${JSON.stringify(c.temperatura)} or r._field == ${JSON.stringify(c.umidade)}))\n |> group(columns: ["_field"])`;
 const campos=' |> keep(columns: ["_time", "_field", "_value"])';
 return {historico:filtro+`\n |> aggregateWindow(every: ${periodos[p].janela}, fn: mean, createEmpty: false)\n`+campos,
  atual:filtro.replace(`range(start: -${p})`,'range(start: -30d)')+'\n |> last()\n'+campos};
}
function pontos(registros,c){
 const dados={temperatura:[],umidade:[]};
 for(const r of registros){const tipo=r._field===c.temperatura?'temperatura':r._field===c.umidade?'umidade':null;
  if(!tipo||!r._value?.trim())continue;
  const valor=Number(r._value),tempo=Date.parse(r._time);
  if(Number.isFinite(valor)&&Number.isFinite(tempo))dados[tipo].push({tempo,valor});
 }
 for(const pontos of Object.values(dados))pontos.sort((a,b)=>a.tempo-b.tempo);
 return dados;
}
async function consultar(c,query){
 const destino=new URL('api/v2/query',c.url);destino.searchParams.set('org',c.org);
 let r;
 try{r=await fetch(destino,{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),headers:{Authorization:'Token '+c.token,Accept:'application/csv','Content-Type':'application/json'},body:JSON.stringify({query,dialect:{annotations:[],header:true,dateTimeFormat:'RFC3339'}})});}
 catch{throw Error('Sem resposta do InfluxDB. Confira se está iniciado e se INFLUX_URL está correto.');}
 if(r.status===401||r.status===403)throw Error('O InfluxDB recusou o token. Use um token de leitura do bucket App Android, na organização configurada.');
 if(!r.ok)throw Error(`O InfluxDB respondeu HTTP ${r.status}. Confira organização, bucket, medição e campos no .env.`);
 const partes=[];let tamanho=0;
 for await(const parte of r.body){tamanho+=parte.length;if(tamanho>8*1024*1024){await r.body.cancel().catch(()=>{});throw Error('A consulta retornou dados demais. Reduza o período.');}partes.push(parte);}
 return csv(Buffer.concat(partes).toString('utf8'));
}
async function painel(c,periodo){
 const q=consultas(c,periodo);
 const [hist,ultimo]=await Promise.all([consultar(c,q.historico),consultar(c,q.atual)]);
 const historico=pontos(hist,c),atuais=pontos(ultimo,c),agora=Date.now();
 const atual={};
 for(const tipo of ['temperatura','umidade']){
  const p=atuais[tipo].at(-1);
  atual[tipo]=p?{...p,atrasado:agora-p.tempo>c.atraso*1000,futuro:p.tempo>agora+120000}:null;
 }
 return {atual,historico,periodo,janela:periodos[periodo].segundos,inicio:agora-({'1h':3600,'6h':21600,'24h':86400,'7d':604800,'30d':2592000}[periodo])*1000,fim:agora,consultadoEm:new Date(agora).toISOString()};
}
module.exports={periodos,csv,consultas,pontos,painel};
