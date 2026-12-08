# Monitor de temperatura e umidade — sala de impressão 3D

Projeto próprio para o sensor **TRD1003**. O monitor ambiental consulta diretamente o InfluxDB 2.x. A integração opcional com OEE e Grafana fica no mesmo domínio, atrás do login deste projeto.

## Início mais fácil no Windows

1. Instale Node.js 22 ou superior, se necessário.
2. Extraia o pacote e abra a pasta **Monitor-Ambiente-3D**.
3. Dê dois cliques em **iniciar.cmd**. Na primeira vez, ele cria e abre o `.env`.
4. Preencha **INFLUX_TOKEN** com um token de **leitura do bucket App Android**. Pode colar o token puro; o servidor monta o prefixo Token automaticamente. Não compartilhe esse arquivo.
5. Salve e feche o Bloco de Notas. Acesse **http://localhost:8092** e mantenha o terminal aberto.

Essa porta é diferente das aplicações anteriores. Não precisa encerrar o OEE para executar este monitor.

Pelo CMD ou PowerShell, na pasta onde está este arquivo:

```cmd
copy .env.example .env
notepad .env
npm start
```

O comando `copy` é para a primeira configuração; não sobrescreva um `.env` já preenchido. Não é necessário npm install: não há dependências externas.

## Configuração já preparada pela imagem enviada

- InfluxDB: http://127.0.0.1:8086
- Organização: **7c2e38a0421b1055** (ID mostrado na URL do InfluxDB).
- Bucket: **App Android**.
- Medição: **telemetria**.
- Tag de identificação: **id**.
- Sensor: **TRD1003**.
- Campos: **temperatura** e **umidade**.

Se o InfluxDB estiver em outra máquina, altere INFLUX_URL. Todas essas opções ficam no `.env`; o projeto não contém suas credenciais.

## Tela e histórico

- Valores atuais: última leitura individual de cada campo nos últimos 30 dias, com data e horário.
- Gráfico principal único, em toda a largura: temperatura em verde-petróleo claro (eixo esquerdo, °C) e umidade em amarelo tracejado (eixo direito, %). As escalas são independentes.
- Tela sem menu lateral, com fundo azul-escuro e painéis em azul um pouco mais claro. Título do gráfico: Temperatura/Umidade.
- Logo, nome da sala, status de conexão e textos auxiliares do gráfico removidos da exibição; erros de consulta continuam aparecendo.
- Dois cards compactos, retangulares e com o mesmo azul do painel do gráfico para as leituras atuais. Incluem mínima, média e máxima dos intervalos disponíveis no período selecionado; não representam extremos de amostras brutas.
- Ao passar o cursor pelo gráfico, uma caixa mostra horário, temperatura e umidade com marcadores nas curvas. No celular, toque na área do gráfico.
- Topo compacto e gráfico dimensionado à tela, com texto dos eixos sem distorção.
- Histórico: 1 hora, 6 horas, 24 horas, 7 dias ou 30 dias, sempre com médias de 1 minuto. O seletor altera apenas o período consultado, mantendo fixo o intervalo entre os pontos.
- A linha do gráfico não une intervalos separados por lacunas longas. Não substitui falta de dados por zero.
- Atualização automática a cada 15 segundos, configurável.
- Aviso de leitura atrasada após 10 minutos, configurável conforme o envio do sensor. Se a consulta falhar, os valores anteriores ficam identificados como anteriores.
- Registros paginados e exportação CSV das médias do período selecionado.
- Botão Tela cheia ativa o modo painel, com gráfico conjunto em destaque. Em telas de computador, os registros detalhados ficam ocultos nesse modo; use Sair do modo painel para consultá-los. O modo compacto funciona mesmo se o navegador recusar tela cheia. Horários são exibidos no fuso do navegador.

UMIDADE_MAXIMA é opcional e começa vazia: não há limite genérico configurado para filamentos. Defina com o responsável da sala conforme o material e a orientação do fabricante. O sensor mede o ambiente, não a umidade interna do filamento ou de uma caixa fechada.

## Erros de conexão

Se aparecer 401/403, confirme o token de leitura, o bucket e a organização. Alterações no `.env` exigem encerrar com Ctrl+C e iniciar novamente. O token do Grafana não é utilizado.

O aplicativo somente consulta o banco: não escreve nem apaga medições. As consultas filtram os dois campos numéricos e não incluem o campo porta.

## Integração OEE e Grafana

Depois do login, a página inicial oferece atalhos para **Configuração e operação OEE** e **Portal Grafana**. As rotas `/oee/` e `/dashboards/` passam pelo servidor deste monitor e exigem a mesma sessão autenticada. O navegador não acessa diretamente as portas internas dos módulos.

1. Na instalação atual, o código dos módulos está em `../oee-integrado`. Compile e inicie o backend OEE na mesma máquina, por padrão na porta 8080: `mvn -f ../oee-integrado/backend/pom.xml package` e depois `java -jar ../oee-integrado/backend/target/telemetria-api-1.1.0.jar --server.address=127.0.0.1`.
2. Inicie o portal Grafana na mesma máquina, por padrão na porta 8090, com `PORTAL_HOST=127.0.0.1`, `PORTAL_PORT=8090`, `GRAFANA_URL`, `GRAFANA_PUBLIC_URL`, `GRAFANA_TOKEN` e `OEE_PUBLIC_URL=https://ambiente3d.triadesmart.com.br/oee/`. O token do Grafana permanece no processo do portal.
3. No `.env` deste monitor, confirme `OEE_BACKEND_URL=http://127.0.0.1:8080`, `OEE_PORTAL_URL=http://127.0.0.1:8090` e informe `GRAFANA_PUBLIC_URL` com a mesma origem pública configurada no portal. Reinicie o monitor depois de alterar o `.env`.
4. Mantenha o Cloudflare Tunnel apontado apenas para o monitor (porta 8092). Não publique as portas do backend OEE, do portal ou do Grafana diretamente na internet.

O Portal Grafana usa o mesmo login do monitor para chegar à interface do portal. O Grafana pode pedir uma autenticação própria no iframe; para exibição embutida, habilite `allow_embedding=true` no Grafana e entre nele no navegador. A integração de contas do Grafana com o login do monitor não está configurada por este projeto.

O repositório do monitor e o projeto `oee-integrado` precisam estar instalados na mesma máquina; o módulo OEE não foi copiado para este repositório. Se o monitor estiver em Docker, `127.0.0.1` dentro do container aponta para o próprio container. Nesse caso, configure `OEE_BACKEND_URL`, `OEE_PORTAL_URL` e `GRAFANA_PUBLIC_URL` para endereços internos alcançáveis pelo container, sem expor essas portas publicamente.

## VS Code e Docker

Abra **Monitor-Ambiente-3D.code-workspace**. Há pastas **backend** e **frontend** separadas. Use `npm run check` e `npm test` para verificação.

Com Docker Desktop, depois de preencher o `.env`:

```cmd
docker compose up -d --build
```

No Docker, INFLUX_URL é substituído por **http://host.docker.internal:8086** para alcançar o InfluxDB do Windows. Se ele estiver em outro servidor, acrescente **INFLUX_DOCKER_URL=http://IP_DO_SERVIDOR:8086** ao `.env`. O monitor continua em http://localhost:8092. Para parar: `docker compose down`.

Por padrão, o monitor só fica acessível no próprio computador. Para uma tela em outro computador, configure HOST=0.0.0.0 no modo local e permita a porta na rede interna; a tela exige o login configurado. Em Docker, ajuste também o vínculo da porta no Compose. A abertura para outros computadores é uma escolha da instalação, não é feita automaticamente.

API de leitura utilizada: https://docs.influxdata.com/influxdb/v2/api/query/

## Login

O usuário solicitado e o hash da senha informada já estão configurados em backend/login.config.json. A senha em texto não fica no frontend. A página e /api/painel exigem sessão; use Sair para encerrá-la. A sessão dura até 8 horas e é invalidada quando o servidor reinicia. Cinco tentativas incorretas bloqueiam novas tentativas da mesma origem de rede por até 15 minutos.

LOGIN_USUARIO e LOGIN_SENHA_HASH podem substituir a configuração do arquivo pelo ambiente. O hash usa scrypt com sal; não coloque a senha em texto em LOGIN_SENHA_HASH. O arquivo de configuração é privado do servidor e não é servido como arquivo público.

Para acesso HTTPS via Cloudflare com o monitor local, o cookie reconhece o proxy no loopback. Se o monitor estiver em Docker atrás do Tunnel, configure COOKIE_SEGURO=true no .env e use o endereço HTTPS. Para testar por HTTP local, deixe false.

Veja PUBLICAR-CLOUDFLARE.txt para a rota do Tunnel. O pacote não altera DNS nem instala um conector automaticamente.
