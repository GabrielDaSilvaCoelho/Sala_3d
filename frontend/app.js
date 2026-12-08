'use strict';
const $=id=>document.getElementById(id);
const formato=new Intl.NumberFormat('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1});
const data=t=>new Date(t).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
const ns='http://www.w3.org/2000/svg';
let painel=null,ultimoSucesso=null,pendente=false,geracao=0,pagina=0,registros=[],timer=null;
function el(nome,attrs={},texto){const no=document.createElementNS(ns,nome);for(const [k,v]of Object.entries(attrs))no.setAttribute(k,String(v));if(texto!==undefined)no.textContent=texto;return no;}
function pontoMaisProximo(pontos,tempo){
 let inicio=0,fim=pontos.length;
 while(inicio<fim){const meio=Math.floor((inicio+fim)/2);if(pontos[meio].tempo<tempo)inicio=meio+1;else fim=meio;}
 const antes=pontos[inicio-1],depois=pontos[inicio];
 return !antes?depois:!depois?antes:tempo-antes.tempo<=depois.tempo-tempo?antes:depois;
}
function grafico(){
 const host=$('plot-ambiente');host.replaceChildren();$('tooltip-grafico').hidden=true;
 if(!painel)return;
 const series=[{tipo:'temperatura',nome:'Temperatura',unidade:'°C',cor:'#61d0d2'},{tipo:'umidade',nome:'Umidade',unidade:'%',cor:'#e8cf35'}];
 const w=Math.max(320,host.clientWidth),h=Math.max(230,host.clientHeight),l=w<600?48:60,r=w<600?48:60,top=30,b=36,pw=w-l-r,ph=h-top-b;
 const x=t=>l+(t-painel.inicio)/(painel.fim-painel.inicio)*pw;
 const svg=el('svg',{viewBox:`0 0 ${w} ${h}`,preserveAspectRatio:'none',role:'img','aria-label':'Temperatura e umidade no mesmo período. Eixo esquerdo em graus Celsius; eixo direito em porcentagem. As linhas interrompidas indicam ausência de leitura. Valores disponíveis na tabela abaixo.'});
 const total=series.reduce((n,s)=>n+painel.historico[s.tipo].length,0);
 $('vazio-ambiente').hidden=total>0;$('vazio-ambiente').textContent='Sem histórico neste período';
 for(const [indice,s] of series.entries()){
  s.pontos=painel.historico[s.tipo].filter(p=>p.tempo>=painel.inicio&&p.tempo<=painel.fim);
  let menor=s.pontos.length?Math.min(...s.pontos.map(p=>p.valor)):0,maior=s.pontos.length?Math.max(...s.pontos.map(p=>p.valor)):1;
  const margem=Math.max((maior-menor)*.16,indice?2:1);menor-=margem;maior+=margem;
  if(indice&&s.pontos.every(p=>p.valor>=0&&p.valor<=100)){menor=Math.max(0,menor);maior=Math.min(100,maior);}
  s.y=v=>top+(maior-v)/(maior-menor)*ph;
  const eixo=indice?w-r:l;
  svg.append(el('text',{x:eixo,y:17,fill:s.cor,'font-size':15,'font-weight':650,'text-anchor':indice?'start':'end'},s.unidade));
  for(let i=0;i<=4;i++){
   const yy=top+ph*i/4,v=maior-(maior-menor)*i/4;
   if(!indice)svg.append(el('line',{x1:l,y1:yy,x2:w-r,y2:yy,stroke:'#344b61','stroke-width':1}));
   svg.append(el('text',{x:indice?w-r+12:l-12,y:yy+5,fill:s.cor,'font-size':14,'text-anchor':indice?'start':'end'},s.pontos.length?formato.format(v):'—'));
  }
 }
 const passos=w<600?3:6;
 for(let i=0;i<=passos;i++){
  const t=painel.inicio+(painel.fim-painel.inicio)*i/passos;
  const texto=new Date(t).toLocaleString('pt-BR',painel.periodo.endsWith('d')?{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}:{hour:'2-digit',minute:'2-digit'});
  svg.append(el('text',{x:l+pw*i/passos,y:h-12,fill:'#b7c8d8','font-size':13,'text-anchor':i===0?'start':i===passos?'end':'middle'},texto));
 }
 for(const [indice,s] of series.entries()){
  let caminho='',anterior=null;
  for(const p of s.pontos){const quebra=!anterior||p.tempo-anterior.tempo>painel.janela*2000;caminho+=(quebra?'M':'L')+x(p.tempo).toFixed(2)+','+s.y(p.valor).toFixed(2)+' ';anterior=p;}
  if(caminho)svg.append(el('path',{d:caminho,fill:'none',stroke:s.cor,'stroke-width':indice?2.5:3.5,'stroke-dasharray':indice?'8 5':'none','stroke-linejoin':'round','stroke-linecap':'round','data-serie':s.tipo}));
  if(s.pontos.length<=2000)for(const p of s.pontos)svg.append(el('circle',{cx:x(p.tempo),cy:s.y(p.valor),r:indice?1.6:2,fill:s.cor}));
 }
 const cursor=el('line',{x1:l,x2:l,y1:top,y2:h-b,stroke:'#a9bacb','stroke-dasharray':'4 4',visibility:'hidden'});svg.append(cursor);
 const marcadores=series.map(s=>{const c=el('circle',{r:5,fill:'#193149',stroke:s.cor,'stroke-width':2.5,visibility:'hidden'});svg.append(c);return c;});
 const caixa=$('tooltip-grafico');
 function esconder(){cursor.setAttribute('visibility','hidden');caixa.hidden=true;marcadores.forEach(c=>c.setAttribute('visibility','hidden'));}
 function mostrar(ev){
  const rect=svg.getBoundingClientRect(),px=(ev.clientX-rect.left)/rect.width*w,py=(ev.clientY-rect.top)/rect.height*h;
  if(px<l||px>w-r||py<top||py>h-b){esconder();return;}
  const tempo=painel.inicio+(px-l)/pw*(painel.fim-painel.inicio);
  cursor.setAttribute('x1',px);cursor.setAttribute('x2',px);cursor.setAttribute('visibility','visible');
  $('tooltip-hora').textContent=data(tempo);
  series.forEach((s,i)=>{
   const p=pontoMaisProximo(s.pontos,tempo);
   const perto=p&&Math.abs(p.tempo-tempo)<=painel.janela*1000;
   $('tooltip-'+s.tipo).textContent=perto?`${formato.format(p.valor)} ${s.unidade}`:'Sem leitura';
   $('tooltip-'+s.tipo).title=perto?'Intervalo: '+data(p.tempo):'Sem leitura próxima deste horário';
   marcadores[i].setAttribute('visibility',perto?'visible':'hidden');
   if(perto){marcadores[i].setAttribute('cx',x(p.tempo));marcadores[i].setAttribute('cy',s.y(p.valor));}
  });
  caixa.hidden=false;
  const area=host.closest('.grafico').getBoundingClientRect(),limite=area.width-caixa.offsetWidth-8;
  const esquerda=ev.clientX-area.left+18;
  caixa.style.left=Math.max(8,Math.min(limite,esquerda>limite?ev.clientX-area.left-caixa.offsetWidth-18:esquerda))+'px';
  caixa.style.top=Math.max(8,Math.min(area.height-caixa.offsetHeight-8,ev.clientY-area.top-caixa.offsetHeight-15))+'px';
 }
 svg.addEventListener('pointermove',mostrar);svg.addEventListener('pointerdown',mostrar);svg.addEventListener('pointerleave',esconder);host.append(svg);
}
function estatisticas(){
 const intervalo=painel.janela<60?painel.janela+' s':painel.janela/60+' min';
 for(const tipo of ['temperatura','umidade']){
  const valores=painel.historico[tipo].filter(p=>p.tempo>=painel.inicio&&p.tempo<=painel.fim).map(p=>p.valor);
  const unidade=tipo==='temperatura'?' °C':' %';
  const nums=valores.length?[Math.min(...valores),valores.reduce((s,v)=>s+v,0)/valores.length,Math.max(...valores)]:[null,null,null];
  ['min','media','max'].forEach((campo,i)=>{$(campo+'-'+tipo).textContent=nums[i]===null?'—':formato.format(nums[i])+unidade;});
  $('base-'+tipo).textContent=valores.length?'No período · intervalos de '+intervalo:'Sem histórico no período';
  $('estatisticas-'+tipo).title='Mínima e máxima das médias por intervalo; média aritmética dos intervalos disponíveis. Lacunas não são preenchidas.';
 }
}

function montarRegistros(){
 const mapa=new Map();for(const tipo of ['temperatura','umidade'])for(const p of painel.historico[tipo]){if(!mapa.has(p.tempo))mapa.set(p.tempo,{tempo:p.tempo});mapa.get(p.tempo)[tipo]=p.valor;}
 registros=[...mapa.values()].sort((a,b)=>b.tempo-a.tempo);pagina=Math.min(pagina,Math.max(0,Math.ceil(registros.length/12)-1));tabela();
 $('info-tabela').textContent=`${registros.length} intervalos. As células vazias indicam ausência de leitura nesse intervalo.`;
 $('csv').disabled=!registros.length;
}
function tabela(){
 $('linhas').replaceChildren();const inicio=pagina*12;
 for(const r of registros.slice(inicio,inicio+12)){const tr=document.createElement('tr');for(const v of [data(r.tempo),Number.isFinite(r.temperatura)?formato.format(r.temperatura):'—',Number.isFinite(r.umidade)?formato.format(r.umidade):'—']){const td=document.createElement('td');td.textContent=v;tr.append(td);}$('linhas').append(tr);}
 $('pagina').textContent=registros.length?`${pagina+1} de ${Math.ceil(registros.length/12)}`:'Sem registros';$('anterior').disabled=pagina===0;$('proxima').disabled=inicio+12>=registros.length;
}
function estado(){
 if(!painel)return;
 const c=painel.config,agora=Date.now();let faltando=false,atrasado=false,futuro=false;
 for(const tipo of ['temperatura','umidade']){const p=painel.atual[tipo];const velho=p&&agora-p.tempo>c.atraso*1000;faltando||=!p;atrasado||=velho;futuro||=p?.futuro;
  $(tipo).textContent=p?formato.format(p.valor):'—';$(tipo).closest('.metrica').classList.toggle('desatualizada',!p||velho||p.futuro||!!ultimoSucesso?.erro);
  $('tempo-'+tipo).textContent=p?`${velho?'Última leitura, atrasada':'Leitura'} · ${data(p.tempo)}${p.futuro?' · horário no futuro':''}`:'Sem leitura nos últimos 30 dias';
 }
 let titulo,texto,classe;
 if(ultimoSucesso?.erro){titulo='Conexão interrompida';texto='Os valores exibidos são da última consulta concluída. Tentando reconectar automaticamente.';classe='falha';}
 else if(futuro){titulo='Verificar horário do sensor';texto='Há leitura com horário à frente do relógio do servidor.';classe='atrasado';}
 else if(faltando){titulo='Leitura incompleta';texto='Não há leitura recente dos dois campos. Confira o sensor e a configuração.';classe='atrasado';}
 else if(atrasado){titulo='Leitura atrasada';texto=`O sensor está há mais de ${Math.round(c.atraso/60)} min sem atualizar um dos campos. Os últimos valores foram mantidos.`;classe='atrasado';}
 else if(c.limite!==null&&painel.atual.umidade.valor>c.limite){titulo='Umidade acima do limite';texto=`O valor atual ultrapassa o limite de ${formato.format(c.limite)}% definido para a sala.`;classe='atrasado';}
 else{titulo='Recebendo leituras';texto=c.limite===null?'Temperatura e umidade disponíveis. Nenhum limite de umidade foi configurado.':'Leitura atual de umidade dentro do limite configurado.';classe='online';}
 $('conexao').title=texto;$('conexao').textContent=titulo;$('conexao').className='somente-leitor '+classe;
}
async function carregar(){
 if(pendente)return;pendente=true;const turno=geracao,periodo=$('periodo').value;
 try{const r=await fetch('/api/painel?periodo='+periodo,{cache:'no-store',signal:AbortSignal.timeout(45000)});if(r.status===401){location.replace('/login');return;}const dados=await r.json();if(turno!==geracao)return;
  if(dados.config){$('sensor').textContent=dados.config.sensor;}
  if(!r.ok)throw Error(dados.erro||'Não foi possível consultar os dados.');
  painel=dados;ultimoSucesso={erro:false};$('erro').hidden=true;$('consulta').textContent='Consultado às '+new Date(dados.consultadoEm).toLocaleTimeString('pt-BR');
  $('rodape').textContent=`Sensor ${dados.config.sensor} · Atualização a cada ${dados.config.atualizacao}s`;
  const janela=dados.janela<60?`${dados.janela} segundos`:`${dados.janela/60} minutos`;
  $('agregacao').textContent=`Médias de ${janela} · Temperatura no eixo esquerdo (°C) e umidade no direito (%). Lacunas de comunicação permanecem visíveis.`;
  grafico();estatisticas();montarRegistros();estado();
  if(timer)clearInterval(timer);timer=setInterval(()=>{if(!document.hidden)carregar();},dados.config.atualizacao*1000);
 }catch(e){if(turno!==geracao)return;$('erro').textContent=e.name==='TimeoutError'?'A consulta demorou para responder. Tentando novamente automaticamente.':e.message;$('erro').hidden=false;ultimoSucesso={erro:true};if(painel)estado();else{$('conexao').textContent='Sem consulta';$('conexao').className='somente-leitor falha';}}
 finally{pendente=false;if(turno!==geracao)carregar();}
}
$('periodo').addEventListener('change',()=>{geracao++;$('tooltip-grafico').hidden=true;for(const tipo of ['temperatura','umidade']){for(const campo of ['min','media','max'])$(campo+'-'+tipo).textContent='—';$('base-'+tipo).textContent='Carregando período…';}$('plot-ambiente').replaceChildren();$('vazio-ambiente').textContent='Carregando período…';$('vazio-ambiente').hidden=false;$('hover-grafico').textContent='—';registros=[];pagina=0;tabela();$('info-tabela').textContent='Carregando período…';$('csv').disabled=true;carregar();});
$('anterior').addEventListener('click',()=>{if(pagina>0){pagina--;tabela();}});$('proxima').addEventListener('click',()=>{if((pagina+1)*12<registros.length){pagina++;tabela();}});
$('csv').addEventListener('click',()=>{const csv=['Data e hora (ISO);Temperatura média (°C);Umidade média (%)',...registros.map(r=>[new Date(r.tempo).toISOString(),r.temperatura===undefined?'':String(r.temperatura).replace('.',','),r.umidade===undefined?'':String(r.umidade).replace('.',',')].join(';'))].join('\r\n');const url=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=`ambiente-${painel.config.sensor.replace(/[^a-z0-9_-]/gi,'_')}-${painel.periodo}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
$('tela-cheia').addEventListener('click',async()=>{const ligado=!document.documentElement.classList.contains('modo-painel');document.documentElement.classList.toggle('modo-painel',ligado);$('tela-cheia').textContent=ligado?'Sair do modo painel':'Tela cheia';try{if(ligado&&!document.fullscreenElement)await document.documentElement.requestFullscreen();else if(!ligado&&document.fullscreenElement)await document.exitFullscreen();}catch{/* O layout compacto continua funcionando mesmo sem permissão de tela cheia. */}});
document.addEventListener('fullscreenchange',()=>{$('tela-cheia').textContent=document.documentElement.classList.contains('modo-painel')?'Sair do modo painel':'Tela cheia';});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)carregar();});
setInterval(()=>{$('relogio').textContent=new Date().toLocaleString('pt-BR',{weekday:'short',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'});estado();},1000);
timer=setInterval(()=>{if(!document.hidden)carregar();},15000);carregar();

$('atualizar').addEventListener('click',()=>carregar());

let quadroResize;
window.addEventListener('resize',()=>{cancelAnimationFrame(quadroResize);quadroResize=requestAnimationFrame(()=>{if(painel&&painel.periodo===$('periodo').value)grafico();});});

$('sair').addEventListener('click',async()=>{try{const r=await fetch('/api/logout',{method:'POST'});if(r.ok)location.replace('/login');else alert('Não foi possível sair. Tente novamente.');}catch{alert('Não foi possível sair. Confira a conexão.');}});
