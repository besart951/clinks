import {serve} from '@hono/node-server';
import {S3Client} from '@aws-sdk/client-s3';
import {basename,join} from 'node:path';
import {readFile} from 'node:fs/promises';
import {startApi} from './harness.ts';
import {MediaStore} from '../../src/media-store.ts';

/** The real application and a disposable migrated database, with locally generated objects in place of external S3. */
export async function loopbackMediaPilot(directory:string,webOrigin:string,port:number){
 const origin=new URL(webOrigin);
 if(origin.hostname!=='127.0.0.1')throw Error('Pilot binds to loopback only');
 const store=new MediaStore(new S3Client({region:'test'}),'synthetic');
 let originReads=0;
 store.renditionBytes=async key=>{
  const file=basename(key);
  if(!/^(?:index\.m3u8|(?:low|high)(?:\.m3u8|-\d{5}\.ts)|poster\.jpg)$/.test(file))throw Error('Unknown fixture');
  originReads++;
  return new Uint8Array(await readFile(join(directory,file)));
 };
 const api=await startApi(undefined,{mediaStorage:store,webOrigin});
 const server=serve({port,hostname:'127.0.0.1',fetch:async req=>{
  const result=await api.app.fetch(req);
  await api.mailWorker.drain();
  return result;
 }});
 return {api,reads:()=>originReads,async stop(){await new Promise<void>((res,rej)=>server.close(e=>e?rej(e):res()));store.client.destroy();await api.stop();}};
}

