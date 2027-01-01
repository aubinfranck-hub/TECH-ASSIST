import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';

export type Platform = 'windows'|'android';
export type Scope = 'view'|'manual-control';
export type Status = 'waiting'|'accepted'|'revoked'|'ended'|'expired';
type Decision = 'approved'|'rejected';
type Proposal = { id: string; state: 'review'|Decision };
export type Pilot = {
  id: string; admin: string; platform: Platform; status: Status; expiresAt: number;
  inviteHash: Buffer; peer?: string; scope?: Scope; qwenConsent?: boolean;
  requestIds: Set<string>; busy: boolean; proposal?: Proposal; abort: AbortController;
};
export class PilotError extends Error { constructor(public status: number, message: string) { super(message); } }
const hash = (s:string) => createHash('sha256').update(s).digest();
export const validPeer = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{3,32}$/.test(v);
const uuid = (v:unknown):v is string => typeof v==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
const live = (s:Pilot) => s.status==='waiting'||s.status==='accepted';
const REFUSE = 'Session introuvable, expirée ou non autorisée.';

export class RemotePilotStore {
  private sessions = new Map<string,Pilot>();
  private usage = new Map<string, number[]>();
  constructor(private now = Date.now) {}
  private refresh(s:Pilot) {
    if (live(s) && this.now() >= s.expiresAt) this.close(s,'expired');
    return s;
  }
  private close(s:Pilot,status:Status) {
    s.status=status; s.abort.abort(); s.peer=undefined; s.scope=undefined; s.qwenConsent=false;
    s.proposal=undefined; s.busy=false; s.requestIds.clear();
  }
  private prune() {
    for(const [id,s] of this.sessions) {
      this.refresh(s);
      if (!live(s) && this.now() > s.expiresAt+5*60_000) this.sessions.delete(id);
    }
    for(const [owner,times] of this.usage) {
      const active=times.filter(t=>t>this.now()-15*60_000);
      if(active.length) this.usage.set(owner,active); else this.usage.delete(owner);
    }
  }
  start(admin:string,platform:unknown) {
    this.prune();
    if(platform!=='windows'&&platform!=='android') throw new PilotError(400,'Choisissez Windows ou Android.');
    if([...this.sessions.values()].some(s=>s.admin===admin&&live(s))) throw new PilotError(409,'Terminez votre session actuelle avant de créer une invitation.');
    if(this.sessions.size>=500) throw new PilotError(503,'Pilote momentanément indisponible.');
    const invite=randomBytes(24).toString('base64url');
    const s:Pilot={id:randomUUID(),admin,platform,status:'waiting',expiresAt:this.now()+5*60_000,inviteHash:hash(invite),requestIds:new Set(),busy:false,abort:new AbortController()};
    this.sessions.set(s.id,s);
    return {session:this.view(s),invite};
  }
  current(admin:string) {
    this.prune(); const s=[...this.sessions.values()].find(s=>s.admin===admin&&live(s));return s?this.view(s):null;
  }
  admin(id:unknown,admin:string) {
    if(!uuid(id)) throw new PilotError(404,REFUSE);
    const s=this.sessions.get(id);
    if(!s||s.admin!==admin) throw new PilotError(404,REFUSE);
    return this.refresh(s);
  }
  owner(id:unknown,invite:unknown) {
    if(!uuid(id)||typeof invite!=='string'||! /^[A-Za-z0-9_-]{32}$/.test(invite)) throw new PilotError(404,REFUSE);
    const s=this.sessions.get(id);
    if(!s||!timingSafeEqual(s.inviteHash,hash(invite))) throw new PilotError(404,REFUSE);
    return this.refresh(s);
  }
  accept(s:Pilot,body:Record<string,unknown>) {
    if(s.status!=='waiting') throw new PilotError(409,'Invitation déjà utilisée ou close.');
    if(body.ownerConsent!==true||!validPeer(body.peer)||(body.scope!=='view'&&body.scope!=='manual-control')||typeof body.qwenConsent!=='boolean')
      throw new PilotError(400,'Identifiant RustDesk et autorisation explicite requis.');
    s.status='accepted';s.peer=body.peer;s.scope=body.scope;s.qwenConsent=body.qwenConsent;
    s.expiresAt=this.now()+20*60_000;
    return this.ownerView(s);
  }
  end(s:Pilot,by:'admin'|'owner') {
    if(live(s)) this.close(s,by==='owner'?'revoked':'ended');
    return this.view(s);
  }
  view(s:Pilot) {
    return {id:s.id,platform:s.platform,status:s.status,expiresAt:s.expiresAt,
      peer:s.status==='accepted'?s.peer:undefined,scope:s.status==='accepted'?s.scope:undefined,
      qwenConsent:s.status==='accepted'&&s.qwenConsent===true,busy:s.busy,proposal:s.proposal};
  }
  ownerView(s:Pilot) {
    return {platform:s.platform,status:s.status,expiresAt:s.expiresAt,scope:s.scope,qwenConsent:s.qwenConsent===true};
  }
  begin(s:Pilot,requestId:unknown) {
    this.refresh(s);this.prune();
    if(s.status!=='accepted'||!s.qwenConsent) throw new PilotError(403,'Accord propriétaire pour Qwen et session active requis.');
    if(!uuid(requestId)) throw new PilotError(400,'Identifiant de capture invalide.');
    if(s.requestIds.has(requestId)) throw new PilotError(409,'Capture déjà soumise. Aucun second appel.');
    if(s.busy||s.proposal?.state==='review') throw new PilotError(409,'Une analyse ou décision est encore en attente.');
    const calls=this.usage.get(s.admin)||[];
    if(calls.length>=5) throw new PilotError(429,'Limite de cinq analyses par administrateur et par quinze minutes.');
    if(s.requestIds.size>=20) throw new PilotError(429,'Limite de session atteinte.');
    s.requestIds.add(requestId);s.busy=true;this.usage.set(s.admin,[...calls,this.now()]);
    return s.abort.signal;
  }
  finish(s:Pilot,requestId:string) {
    if(this.refresh(s).status!=='accepted') throw new PilotError(410,'Session terminée : suggestion écartée.');
    s.busy=false;s.proposal={id:requestId,state:'review'};
  }
  failed(s:Pilot) {s.busy=false;}
  decide(s:Pilot,proposalId:unknown,decision:unknown) {
    if(this.refresh(s).status!=='accepted') throw new PilotError(410,'Session terminée.');
    if(decision!=='approved'&&decision!=='rejected') throw new PilotError(400,'Choix invalide.');
    if(s.proposal?.id!==proposalId||s.proposal?.state!=='review') throw new PilotError(409,'Suggestion expirée ou déjà évaluée.');
    s.proposal={id:s.proposal.id,state:decision}; return this.view(s);
  }
}
