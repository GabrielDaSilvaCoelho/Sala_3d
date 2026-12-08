const fs=require('node:fs');
const path=require('node:path');
const raiz=path.resolve(__dirname,'..');
const arquivo=path.join(raiz,'.env');
// O arquivo deste projeto prevalece sobre variáveis herdadas de outros iniciadores.
if(fs.existsSync(arquivo)) Object.assign(process.env,require('node:util').parseEnv(fs.readFileSync(arquivo,'utf8')));
try {
 const {configurar,criarServidor}=require('./servidor.cjs');
 const config=configurar(process.env);
 const servidor=criarServidor(config);
 servidor.on('error',erro=>{console.error(erro.code==='EADDRINUSE'?`A porta ${config.porta} está ocupada. Ajuste PORT no .env.`:'Não foi possível iniciar o monitor.');process.exitCode=1;});
 servidor.listen(config.porta,config.host,()=>console.log(`Monitor TRD1003: http://localhost:${config.porta}\nMantenha esta janela aberta. Ctrl+C encerra.\n${config.token?'Token de leitura configurado.':'Preencha INFLUX_TOKEN no .env e reinicie para consultar os dados.'}`));
 process.on('SIGINT',()=>{servidor.closeAllConnections();servidor.close();});
 process.on('SIGTERM',()=>{servidor.closeAllConnections();servidor.close();});
} catch(erro) {console.error(erro.message);process.exitCode=1;}
