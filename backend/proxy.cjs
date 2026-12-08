'use strict';

const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const HOP_BY_HOP = new Set([
  'connection',
  'content-encoding',
  'content-length',
  'content-security-policy',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'set-cookie',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

function prefixarOee(conteudo) {
  return conteudo
    .replaceAll('href="/"', 'href="/oee/"')
    .replaceAll('href="/visualizacao"', 'href="/dashboards/"')
    .replace(/(["'`])\/api\//g, '$1/oee/api/')
    .replace(/(["'`])\/assets\//g, '$1/oee/assets/')
    .replace(/(["'`])\/(conclusao|operacao|simulador)\.html/g, '$1/oee/$2.html')
    .replace(/(["'`])\/visualizacao(?=[?#"'`])/g, '$1/dashboards/');
}

function prefixarPortal(conteudo) {
  return conteudo
    .replaceAll('href="/"', 'href="/dashboards/"')
    .replace(/(["'`])\/api\//g, '$1/dashboards/api/')
    .replace(/(["'`])\/(estilo\.css|portal\.js|logo-triade\.png)(?=[?#"'`])/g, '$1/dashboards/$2');
}

function reescreverRedirecionamento(valor, base, prefixo) {
  if (!valor) return valor;
  try {
    const destino = new URL(valor, base);
    if (destino.origin !== base.origin) return valor;
    const caminhoBase = base.pathname.replace(/\/$/, '');
    const caminho = destino.pathname.startsWith(caminhoBase)
      ? destino.pathname.slice(caminhoBase.length)
      : destino.pathname;
    destino.pathname = `${prefixo}${caminho.startsWith('/') ? caminho : `/${caminho}`}`;
    return destino.href;
  } catch {
    return valor;
  }
}

async function proxy(req, res, base, prefixo, reescrever = valor => valor) {
  const entrada = new URL(req.url, 'http://monitor.local');
  const caminho = entrada.pathname.slice(prefixo.length).replace(/^\/+/, '');
  const destino = new URL(caminho, base);
  destino.search = entrada.search;

  const cabecalhos = new Headers();
  for (const nome of ['accept', 'content-type', 'content-length', 'if-modified-since', 'if-none-match']) {
    const valor = req.headers[nome];
    if (valor) cabecalhos.set(nome, valor);
  }

  try {
    const temCorpo = !['GET', 'HEAD'].includes(req.method);
    const resposta = await fetch(destino, {
      method: req.method,
      headers: cabecalhos,
      ...(temCorpo ? { body: req, duplex: 'half' } : {}),
      redirect: 'manual',
      signal: AbortSignal.timeout(45000),
    });
    const saida = {};
    for (const [nome, valor] of resposta.headers) {
      if (HOP_BY_HOP.has(nome.toLowerCase())) continue;
      saida[nome] = nome.toLowerCase() === 'location'
        ? reescreverRedirecionamento(valor, base, prefixo)
        : valor;
    }

    const tipo = resposta.headers.get('content-type') || '';
    if (/^(text\/html|text\/css|application\/javascript|text\/javascript)/i.test(tipo)) {
      const texto = await resposta.text();
      const corpo = Buffer.from(reescrever(texto), 'utf8');
      saida['content-length'] = String(corpo.length);
      res.writeHead(resposta.status, saida);
      res.end(corpo);
      return;
    }

    res.writeHead(resposta.status, saida);
    if (!resposta.body || req.method === 'HEAD') {
      res.end();
      return;
    }
    await pipeline(Readable.fromWeb(resposta.body), res);
  } catch {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ erro: 'Módulo indisponível. Confira se o serviço OEE correspondente está em execução e acessível.' }));
    } else {
      res.destroy();
    }
  }
}

module.exports = { proxy, prefixarOee, prefixarPortal };
