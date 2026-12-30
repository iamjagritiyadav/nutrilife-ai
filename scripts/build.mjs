import { cp, rm, mkdir } from 'node:fs/promises';
await rm('dist', {recursive:true,force:true});
await mkdir('dist',{recursive:true});
await cp('public','dist',{recursive:true});
console.log('Static dashboard built to dist. /api functions are deployed separately by Vercel.');
