@echo off
cd /d "%~dp0"
if not exist .env (
  copy .env.example .env >nul
  echo Preencha o token de leitura do InfluxDB no arquivo que sera aberto.
  notepad .env
  echo Depois de salvar o arquivo, pressione uma tecla para iniciar.
  pause >nul
)
node backend\start.cjs
pause
