import { createReadStream, existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const packaged = fileURLToPath(new URL('./site/',import.meta.url));
const sourceBuild = fileURLToPath(new URL('../dist/tradelens/browser/',import.meta.url));
const root = path.resolve(existsSync(packaged) ? packaged : sourceBuild);
const index = path.join(root,'index.html');
const port = Number(process.env.TRADELENS_PORT ?? 3000);
if (!Number.isInteger(port) || port<1 || port>65535) {
  console.error('TRADELENS_PORT must be a valid TCP port.');
  process.exit(1);
}
const media = {
  '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8', '.json':'application/json',
  '.svg':'image/svg+xml', '.webp':'image/webp', '.woff2':'font/woff2',
};
try {
  await stat(index);
} catch {
  console.error('Build TradeLens first with npm run build.');
  process.exit(1);
}
createServer(async (request,response)=>{
  try {
    if (request.method!=='GET' && request.method!=='HEAD') {
      response.writeHead(405,{Allow:'GET, HEAD'}).end();
      return;
    }
    const url = new URL(request.url,'http://localhost');
    let file = path.resolve(root,'.'+decodeURIComponent(url.pathname));
    if (file !== root && !file.startsWith(root+path.sep)) {
      response.writeHead(404).end();
      return;
    }
    let asset = await stat(file).catch(()=>null);
    if (!asset?.isFile() && !path.extname(url.pathname)) {
      file = index;
      asset = await stat(file);
    }
    if (!asset?.isFile()) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200,{
      'Content-Type':media[path.extname(file)]??'application/octet-stream',
      'Content-Length':asset.size,
      'X-Content-Type-Options':'nosniff',
      'Cache-Control':'no-cache',
    });
    if (request.method==='HEAD') response.end();
    else createReadStream(file).on('error',()=>response.destroy()).pipe(response);
  } catch {
    if (!response.headersSent) response.writeHead(400);
    response.end();
  }
}).listen(port,'127.0.0.1',()=>console.log('TradeLens is available at http://localhost:'+port));
