import { newId } from '@clinks/domain/ids';
import { roleGrants } from '@clinks/domain/permissions';
import type { ViewerContext, ViewerSummary } from '@clinks/contracts/media-viewer';
import type { StoredSession } from '../session/auth-gateway.ts';
import { browserStorage, StoragePreferences } from '../platform/web-storage.ts';
import { WorkspaceCache,emptySnapshot } from './database.ts';
import { roleFor } from './account-api.ts';
import type { PublicLanguage } from './public-booking.ts';
import type { MediaViewerRepository } from './media-viewer.ts';

const sessionKey='clinks.demo.media-viewer.session';
export function mockMediaViewer(ctx:ViewerContext,lang:PublicLanguage): MediaViewerRepository {
 const storage=browserStorage(), prefs=new StoragePreferences(storage);
 let challenge:{id:string;expires:number;tries:number;email:string}|undefined;
 function identity(){return prefs.read<StoredSession|null>('clinks.workspace.session',null);}
 function refuse(key:string):never{throw new Error(lang.t(key));}
 function team(){
  const s=identity();
  if(!s?.verified||s.impersonatorId||s.tenantId!==ctx.tenantId)refuse('error.forbidden');
  const db=new WorkspaceCache({storage,seed:emptySnapshot,localize:lang.t,conditions:()=>({offline:false,minLatency:0,maxLatency:0,failureRate:0})},'clinks.workspace.database.v2');
  const role=roleFor(db,s.userId,s.tenantId);
  const m=db.table('memberships').find(x=>x.tenantId===s.tenantId&&x.userId===s.userId&&x.status==='active');
  if(!m||m.platformAccess||!(roleGrants(role,'spitex.read')||roleGrants(role,'spitex.own.read')))refuse('error.forbidden');
  return s.userId;
 }
 function open(key:string,account:string|null){
  const idKey='clinks.demo.media-viewer.id:'+ctx.tenantId+':'+ctx.scope+':'+key;
  const viewerId=prefs.read<string|null>(idKey,null)??newId();prefs.write(idKey,viewerId);
  const summary={...ctx,viewerId,linkedPatient:false};
  prefs.write(sessionKey,{summary,account,expires:Date.now()+8*3600000});
  return summary;
 }
 return {
  async current(){
   const saved=prefs.read<{summary:ViewerSummary;account:string|null;expires:number}|null>(sessionKey,null);
   if(!saved||saved.expires<=Date.now()||saved.summary.tenantId!==ctx.tenantId||saved.summary.scope!==ctx.scope||saved.account&&identity()?.userId!==saved.account)return null;
   if(ctx.scope==='spitex')team();return saved.summary;
  },
  async code(email,invitation){
   const id=newId();challenge=ctx.scope==='physio'&&!invitation?{id,email,tries:0,expires:Date.now()+600000}:undefined;return {id};
  },
  async confirm(id,code){
   if(!challenge||challenge.id!==id||challenge.expires<=Date.now()||++challenge.tries>5||code!=='000000')refuse('error.ws.invalid_code');
   const email=challenge.email;challenge=undefined;return open(email.toLowerCase(),null);
  },
  async account(invitation){
   const s=identity();if(!s?.verified||invitation)refuse('error.unauthorized');
   return open(ctx.scope==='spitex'?team():s.userId,s.userId);
  },
  async logout(){prefs.remove(sessionKey);}
 };
}
