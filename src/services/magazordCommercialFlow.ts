import { COMMERCIAL_STEPS, CommercialIssue, assertCommercialSession, commercialIdentity, commercialProgress, type CommercialReview, type CommercialProgress, type CommercialStep, type CommercialStatus } from '../../shared/magazordCommercialFlow.js';
import type { User } from '../types';
import type { LocalPhotoSession } from './localPhotoSession';
import { submitMagazordRegistration } from './magazordRegistration';
import { requestMagazordAuthor } from './magazordCharacteristics';
import { prepareMagazordPrice, submitMagazordPrice } from './magazordPrice';
import { magazordStock } from './magazordStock';
import { requestMagazordSeo } from './magazordSeo';
import { createMediaQueue, type MediaQueueSnapshot } from './mediaQueue';

export type CommercialMode = 'run'|'consult';
export type CommercialPorts = Record<CommercialStep, (mode: CommercialMode) => Promise<CommercialStatus>> & {
  reselectImage?: (id:string,file:Blob)=>Promise<void>; dispose?:()=>void;
};
const locks = new Set<string>();
export const commercialStorageKey = (user: User, parent: string, child: string) => `isbn-commercial:v1:${user.id}:${user.storeId}:${JSON.stringify([parent,child])}`;
export interface CommercialSession { review: CommercialReview; registrationAttempted: boolean; media: MediaQueueSnapshot }

/** Local observations never bypass backend checks. Every resumed step consults its own journal. */
export function createCommercialCoordinator(options: {
  session: CommercialSession; isCurrent: () => boolean; save: (session: CommercialSession) => void;
  ports: CommercialPorts; onProgress?: (progress: CommercialProgress) => void;
}) {
  const {session,ports,isCurrent,save,onProgress} = options;
  assertCommercialSession(session);
  const frozen = JSON.stringify(session.review);
  const lockKey = session.review.identity+':'+JSON.stringify([session.review.input.parentCode,session.review.input.childCode]);
  let busy = false, progress = commercialProgress(session.review);
  const check = () => {
    try {assertCommercialSession(session);}catch{throw new CommercialIssue('intervention','A seleção preservada mudou. Não envie novas imagens.');}
    if (!isCurrent() || JSON.stringify(session.review) !== frozen) throw new CommercialIssue('intervention','A sessão, loja ou revisão mudou. Preserve a operação.');
  };
  const emit = () => { if (isCurrent()) onProgress?.(structuredClone(progress)); };
  return {
    getProgress: () => structuredClone(progress),
    images(associated: number, total: number) { if (isCurrent()) { progress.associated=associated; progress.total=total; emit(); } },
    async execute(mode: CommercialMode = 'run') {
      if (busy || locks.has(lockKey)) return structuredClone(progress);
      busy=true; locks.add(lockKey); progress.complete=false; progress.message=undefined;
      let current: CommercialStep='preflight';
      try {
        check();
        // Persist the entire frozen intent before any backend mutation.
        if (mode === 'run') save(session);
        for (const step of COMMERCIAL_STEPS) {
          current=step; check();
          if (progress.steps[step] === 'not_applicable') continue;
          // Preflight is repeated by the backend for an unstarted/prepared registration.
          if (step==='preflight' && session.registrationAttempted) { progress.steps.preflight='waiting'; continue; }
          if (step!=='characteristics' || progress.steps[step]!=='confirmed') progress.steps[step]='running';
          emit();
          if (step==='registration' && mode==='run') { session.registrationAttempted=true; save(session); }
          const observed=await ports[step](mode); check();
          const status:CommercialStatus=['confirmed','waiting','failed','uncertain','intervention'].includes(observed)?observed:'intervention';
          progress.steps[step]=status;
          if (step==='registration' && status==='confirmed') progress.steps.preflight='confirmed';
          emit();
          if (!['confirmed','not_applicable'].includes(status)) break;
        }
        progress.complete=COMMERCIAL_STEPS.every(step=>['confirmed','not_applicable'].includes(progress.steps[step]))
          && progress.associated===progress.total && progress.total===session.review.media.items.length;
      } catch(error) {
        progress.steps[current]=error instanceof CommercialIssue ? error.status : current==='preflight' ? 'failed' : 'uncertain';
        progress.message=error instanceof CommercialIssue ? error.message : current==='preflight'
          ? 'Pré-validação não confirmada. Revise os dados e a disponibilidade do serviço.'
          : 'Resultado não confirmado. Consulte o estado antes de continuar; nenhuma etapa será reenviada automaticamente.';
      } finally { busy=false; locks.delete(lockKey); emit(); }
      return structuredClone(progress);
    },
  };
}

export function commercialPorts(options: {
  session: CommercialSession; user: User; photos?: LocalPhotoSession; isCurrent: () => boolean;
  save: (session: CommercialSession) => void; images: (associated:number,total:number)=>void;
}): CommercialPorts {
  const {session,user,photos,isCurrent,save,images}=options, r=session.review;
  const guard=()=>{if(!isCurrent() || commercialIdentity(user)!==r.identity || !user.active) throw new CommercialIssue('intervention','A sessão ou loja mudou. Entre novamente para consultar a operação.');};
  const call=async<T>(request:()=>Promise<T>):Promise<T>=>{guard();const result=await request();guard();return result;};
  const registration=(action:'preview'|'create'|'status')=>call(()=>submitMagazordRegistration(action,r.id,r.input,user,r));
  const author=(action:'capture'|'prepare'|'send'|'status', fingerprint?:string)=>call(()=>requestMagazordAuthor(action,r.id,user,r.input.parentCode,r.input.childCode,
    action==='capture'?{bibliography:r.bibliography}:{fingerprint,expectedAuthor:r.bibliography.author}));
  let mediaQueue:ReturnType<typeof createMediaQueue>|undefined;
  const queue=()=>{
    if(mediaQueue)return mediaQueue;
    const context={registrationId:r.id,childCode:r.input.childCode,user};
    mediaQueue=createMediaQueue({context,saved:session.media,getContext:()=>isCurrent()?context:null,
      restoredPhoto:reference=>photos?.get(reference)?.photo,
      onRelease:id=>{const reference=session.media.items.find(item=>item.id===id)?.reference;if(reference)photos?.release(reference);},
      saveSnapshot:snapshot=>{guard();session.media=snapshot;save(session);},
      onProgress:progress=>{guard();images(progress.associated,progress.total);}});
    return mediaQueue;
  };
  return {
    dispose(){mediaQueue?.dispose();},
    async reselectImage(id,file){await call(()=>queue().reselect(id,file));},
    async preflight(mode) {
      if(mode==='consult')return 'waiting';
      queue(); // Validate frozen queue scope, hashes and metadata before the first write.
      for(const item of r.media.items) if(item.kind==='local'&&!photos?.get(item.reference)?.photo)
        throw new CommercialIssue('failed','Fotografia preparada indisponível. Recupere a seleção antes de iniciar.');
      let result;
      try {result=await registration('preview');}
      catch(error){throw error instanceof CommercialIssue?error:new CommercialIssue('failed',error instanceof Error?error.message:'Pré-validação indisponível.');}
      if(result.commercialReady!==true)throw new CommercialIssue('failed','Pré-validação comercial não confirmada.');
      return 'confirmed';
    },
    async registration(mode) {
      let result=await registration('status');
      if(result.status!=='verified' && mode==='run')result=await registration('create');
      return result.status==='verified'?'confirmed':['not_started','prepared'].includes(result.stage)?'waiting':'uncertain';
    },
    async characteristics(mode) {
      let result=await author('status');
      if(result.status==='confirmed')return 'confirmed';
      if(result.confirmationRecorded)throw new CommercialIssue('intervention',result.currentVerification==='divergent'
        ? 'Confirmação bibliográfica original preservada. Os valores atuais divergem; solicite conferência sem reenviar.'
        : 'Confirmação bibliográfica original preservada. A leitura atual não foi concluída; consulte novamente sem reenviar.');
      if(result.status==='uncertain')return 'uncertain';
      if(mode==='consult')return 'waiting';
      if(result.status==='bibliography_missing')await author('capture');
      result=await author('prepare');
      if(result.status==='confirmed')return 'confirmed';
      if(result.status!=='prepared')return 'intervention';
      result=await author('send',result.fingerprint);
      return result.status==='confirmed'?'confirmed':'uncertain';
    },
    async price(mode) {
      const preview=await call(()=>prepareMagazordPrice(r.id,r.price,user));
      if(preview.parentCode!==r.input.parentCode || preview.childCode!==r.input.childCode || preview.tableId!==1 || !preview.operationId)
        return 'intervention';
      const attempted=['price_started','price_verified'].includes(preview.operationStage || '');
      if(mode==='consult'&&!attempted)return 'waiting';
      if(!preview.writesEnabled)return 'intervention';
      const result=await call(()=>submitMagazordPrice(r.id,r.price,preview.operationId!,user,attempted));
      return result.stage==='price_verified'?'confirmed':'uncertain';
    },
    async stock(mode) {
      const state=await call(()=>magazordStock('prepare',r.id,r.quantity,user));
      if(state.childCode!==r.input.childCode)return 'intervention';
      if(state.stage==='stock_verified')return 'confirmed';
      if(state.stage==='stock_started')return 'intervention';
      if(mode==='consult')return 'waiting';
      const result=await call(()=>magazordStock('send',r.id,r.quantity,user,state.operationId));
      return result.stage==='stock_verified'?'confirmed':'uncertain';
    },
    async media(mode) {
        let state=await call(()=>queue().consultStatus());
        if(state.uncertain)return 'uncertain';
        if(state.mediaStatus!=='complete' && mode==='run')state=await call(()=>queue().run());
        images(state.associated,state.total);
        return state.mediaStatus==='complete'?'confirmed':state.uncertain?'uncertain':state.needsSelection?'intervention':mode==='consult'?'waiting':'failed';
    },
    async seo(mode) {
      const request=(action:'status'|'prepare'|'send'|'reconcile',proof?:{operationId:string;fingerprint:string})=>
        call(()=>requestMagazordSeo(action,r.id,user,action==='prepare'?r.seo:undefined,proof));
      let state=await request('status');
      if(state.status==='confirmed')return 'confirmed';
      if(['attempt_started','reconciling','uncertain'].includes(state.status)) {
        state=await request('reconcile');return state.status==='confirmed'?'confirmed':'uncertain';
      }
      if(mode==='consult')return 'waiting';
      state=await request('prepare');
      if(state.status==='confirmed')return 'confirmed';
      if(state.status!=='prepared'||!state.writeEnabled||!state.operationId||!state.fingerprint)return 'intervention';
      state=await request('send',{operationId:state.operationId,fingerprint:state.fingerprint});
      return state.status==='confirmed'?'confirmed':'uncertain';
    },
  };
}
