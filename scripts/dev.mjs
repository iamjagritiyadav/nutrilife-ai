import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {Readable} from 'node:stream';
try { process.loadEnvFile('.env.local') } catch {}
const root=resolve('public');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png'};
const server=createServer(async(req,res)=>{
  try {
    const url=new URL(req.url,'http://localhost');
    if(['/api/chat','/api/foods'].includes(url.pathname)){
      const handler=await import('../api/'+url.pathname.split('/').at(-1)+'.js');
      const body=['GET','HEAD'].includes(req.method)?undefined:Readable.toWeb(req);
      const request=new Request(url,{method:req.method,headers:req.headers,body,...(body?{duplex:'half'}:{})});
      const response=await (handler[req.method]?.(request)??new Response('Method not allowed',{status:405}));
      res.writeHead(response.status,Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));return;
    }
    const path=resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
    if(!path.startsWith(root+sep)){res.writeHead(403);res.end();return;}
    const data=await readFile(path);res.writeHead(200,{'content-type':types[extname(path)]||'application/octet-stream'});res.end(data);
  }catch(e){res.writeHead(404);res.end('Not found');}
});
server.listen(Number(process.env.PORT||4173),'0.0.0.0',()=>console.log('NutriLife: http://localhost:'+(process.env.PORT||4173)));
