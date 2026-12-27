"use strict";
// Exercise the deployed callable handlers with a small in-memory Firestore transaction double.
// No production credentials or student data are used.
const test=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm");
const fs=require("node:fs");
const path=require("node:path");
const source=fs.readFileSync(path.join(__dirname,"..","index.js"),"utf8");
function setup(initial={},options={}){
 const records=new Map(Object.entries(initial));let uidCounter=0;
 function collection(path,filters=[],limit=Infinity){
  return {doc(id){return ref(path+"/"+(id||"audit-"+(++uidCounter)));},path,
   where(key,op,value){return collection(path,[...filters,[key,op,value]],limit);},
   orderBy(){return this;},limit(n){return collection(path,filters,n);},
   async get(){const prefix=path+"/",docs=[...records.keys()].filter(k=>k.startsWith(prefix)&&!k.slice(prefix.length).includes("/"))
    .map(k=>snap(ref(k))).filter(doc=>filters.every(([k,op,v])=>op==="=="&&doc.get(k)===v)).slice(0,limit);
    return {docs,size:docs.length,empty:!docs.length};}
  };
 }
 function ref(p){
  return {path:p,id:p.split("/").at(-1),collection(name){return collection(p+"/"+name);},get:async()=>snap(ref(p)),update:async d=>records.set(p,{...records.get(p),...d})};
 }
 function snap(r){
  const data=records.get(r.path);
  return {exists:records.has(r.path),ref:r,id:r.id,data:()=>data,get:k=>data?.[k]};
 }
 const db={collection,runTransaction:async fn=>{
  const writes=[];
  const tx={get:async r=>r.get?r.get():snap(r),set:(r,d,o)=>writes.push(()=>records.set(r.path,o?.merge?{...records.get(r.path),...d}:d)),update:(r,d)=>writes.push(()=>records.set(r.path,{...records.get(r.path),...d})),delete:r=>writes.push(()=>records.delete(r.path)),create:(r,d)=>writes.push(()=>records.set(r.path,d))};
  const result=await fn(tx);writes.forEach(write=>write());return result;
 }};
 class HttpsError extends Error{constructor(code,message){super(message);this.code=code;}}
 const firestore=()=>db;firestore.FieldValue={serverTimestamp:()=>"TIMESTAMP",increment:n=>n};
 const exports={};
 vm.runInNewContext(source+"\nexports.__requirements=selectionRequirements;",{
  exports,require:name=>{
   if(name==="firebase-functions/v2/https")return {onCall:(_opts,handler)=>handler,HttpsError};
   if(name==="firebase-functions/params")return {defineString:(name,opts)=>({value:()=>name==="BEACON_EMAIL_ENABLED"&&options.mailEnabled?"true":opts.default})};
   if(name==="firebase-admin")return {initializeApp:()=>{},firestore};
   if(name==="./beacon-mail")return {deliveryWorker:()=>()=>{},enabled:()=>false};
   return require(name);
  },console
 },{filename:"functions/index.js"});
 return {api:exports,records,audit:()=>[...records.entries()].filter(([key])=>key.startsWith("auditLogs/")).map(([,d])=>d)};
}
const admin=(data,uid="founder")=>({auth:{uid,token:{admin:true}},data});
const reviewer=data=>({auth:{uid:"reviewer",token:{reviewer:true}},data});
const record={cycle:"2027",studentName:"Fictional Student",status:"processing",grade:"12",gpa:3.4,ageBand:"adult",guardianStatus:"not_required",referenceCount:0,verifiedEligibility:false,type:"nomination"};
const promote={entryId:"entry",fromStatus:"processing",reason:"Reviewed the existing fictional nomination and eligibility record.",existingEvidenceConfirmed:true,eligibilityConfirmed:true};
const restore={entryId:"entry",reason:"Accidentally clicked recuse while reviewing.",noConflict:true};
test("admin restores only their own accidental recusal and leaves other recusals intact",async()=>{
 const {api,records,audit}=setup({"entries/entry":record,"entries/entry/recusals/founder":{reason:"Accidental",uid:"founder"},"entries/entry/recusals/other":{uid:"other"}});
 await assert.rejects(api.restoreMyRecusal(reviewer(restore)),{code:"permission-denied"});
 await assert.rejects(api.restoreMyRecusal(admin({...restore,noConflict:false})),{code:"invalid-argument"});
 await assert.rejects(api.restoreMyRecusal(admin(restore,"another-admin")),{code:"failed-precondition"});
 await api.restoreMyRecusal(admin(restore));
 assert.equal(records.has("entries/entry/recusals/founder"),false);
 assert.equal(records.has("entries/entry/recusals/other"),true);
 assert.equal(records.get("entries/entry").status,"processing");
 assert.equal(audit()[0].action,"reviewer_recusal_restored");
 assert.equal(audit()[0].previousReason,"Accidental");
 assert.equal(records.has("entries/entry/reviews/founder"),false);
});
test("existing record advances directly without reference, follow-up, account or reviews",async()=>{
 const {api,records,audit}=setup({"entries/entry":record});
 const result=await api.advanceExistingRecordToFinalist(admin(promote));
 assert.equal(result.status,"finalist");
 const saved=records.get("entries/entry");
 assert.equal(saved.status,"finalist");assert.equal(saved.verifiedEligibility,true);assert.equal(saved.finalistBasis,"existing_record");
 assert.equal(saved.publicId,undefined);assert.equal(saved.referenceCount,0);
 assert.equal(audit()[0].action,"finalist_existing_record");assert.ok(audit()[0].bypassedRequirements.includes("references"));
});
test("advancement enforces consent, grade, GPA, stale stage, authorization and existing-record attestation",async()=>{
 for(const [change,request,code] of [
  [{ageBand:"minor",guardianStatus:"pending"},admin(promote),"failed-precondition"],
  [{ageBand:""},admin(promote),"failed-precondition"],
  [{gpa:2.4},admin(promote),"failed-precondition"],
  [{grade:"8"},admin(promote),"failed-precondition"],
  [{cycle:"2028"},admin(promote),"failed-precondition"],
  [{status:"under_review"},admin(promote),"failed-precondition"],
  [{status:"withdrawn"},admin({...promote,fromStatus:"withdrawn"}),"failed-precondition"],
  [{},reviewer(promote),"permission-denied"],
  [{applicantUid:"founder"},admin(promote),"permission-denied"],
  [{},admin({...promote,existingEvidenceConfirmed:false}),"invalid-argument"],
  [{},admin({...promote,eligibilityConfirmed:false}),"failed-precondition"]
 ]){
  const {api,records}=setup({"entries/entry":{...record,...change}});
  await assert.rejects(api.advanceExistingRecordToFinalist(request),{code});
  assert.equal(records.get("entries/entry").status,change.status||"processing");
 }
 const {api}=setup({"entries/entry":record,"entries/entry/recusals/founder":{uid:"founder"}});
 await assert.rejects(api.advanceExistingRecordToFinalist(admin(promote)),{code:"permission-denied"});
});
test("verified guardian consent permits advancement and later-cycle gates remain",async()=>{
 const {api}=setup({"entries/entry":{...record,ageBand:"minor",guardianStatus:"verified",status:"under_review",verifiedEligibility:true}});
 const result=await api.advanceExistingRecordToFinalist(admin({...promote,fromStatus:"under_review",eligibilityConfirmed:false}));
 assert.equal(result.status,"finalist");
 const pending=api.__requirements({...record,verifiedEligibility:true});
 assert.equal(pending.length,0);
 const future=api.__requirements({...record,cycle:"2028",verifiedEligibility:true});
 assert.ok(future.some(x=>x.code==="references"));assert.ok(future.some(x=>x.code==="follow_up"));
});
test("document preparation is admin-only and requires an active selected record",async()=>{
 const selected={...record,status:"selected",publicId:"BCN-2027-ENTRY000",recognitionName:"Fictional Preferred Name",founderNote:"Congratulations."};
 const {api,audit}=setup({"entries/entry":selected});
 const request={entryId:"entry",kind:"certificate"};
 await assert.rejects(api.prepareRecognitionDocument(reviewer(request)),{code:"permission-denied"});
 await assert.rejects(api.prepareRecognitionDocument({auth:{uid:"student",token:{}},data:request}),{code:"permission-denied"});
 await assert.rejects(api.prepareRecognitionDocument(admin({...request,kind:"other"})),{code:"invalid-argument"});
 const {record:cert}=await api.prepareRecognitionDocument(admin(request));
 assert.equal(cert.recognitionName,"Fictional Preferred Name");assert.equal(cert.publicId,selected.publicId);assert.equal(cert.founderNote,"");
 const {record:letter}=await api.prepareRecognitionDocument(admin({...request,kind:"letter"}));assert.equal(letter.founderNote,"Congratulations.");
 assert.equal(audit().length,2);assert.equal(audit()[0].action,"recognition_document_prepared");
 for(const d of [{...selected,status:"finalist"},{...selected,publicId:null}]){
  const {api}=setup({"entries/entry":d});await assert.rejects(api.prepareRecognitionDocument(admin(request)),{code:"failed-precondition"});
 }
 const blocked=setup({"entries/entry":selected,"entries/entry/recusals/founder":{uid:"founder"}});
 await assert.rejects(blocked.api.prepareRecognitionDocument(admin(request)),{code:"permission-denied"});
 const sandbox=setup({"entries/entry":{...selected,isTest:true,publicId:"TEST-2027-ENTRY000"}});
 const sample=await sandbox.api.prepareRecognitionDocument(admin(request));assert.equal(sample.record.isTest,true);
});

const student=(data,uid="student")=>({auth:{uid,token:{}},data});
const selectedRecord={...record,type:"self",status:"selected",applicantUid:"student",publicId:"BCN-2027-ENTRY000",recognitionName:"Fictional Preferred Name",founderNote:"Private founder note",finalistAt:{},verifiedEligibility:true};
test("withheld results mask all decision stages, scholar ID, Passport and public verification by default",async()=>{
 const {api}=setup({"entries/entry":selectedRecord,"entries/declined":{...selectedRecord,status:"not_selected",publicId:null},"entries/finalist":{...selectedRecord,status:"finalist",publicId:null},"entries/review":{...selectedRecord,status:"under_review",publicId:null}});
 const list=await api.getMyEntries(student({}));
 assert.equal(list.entries.length,4);
 for(const e of list.entries){assert.equal(e.status,"results_pending");assert.equal(e.resultsWithheld,true);}
 for(const id of ["entry","declined","finalist","review"]){
  const {entry}=await api.getMyEntry(student({entryId:id}));
  assert.equal(entry.status,"results_pending");assert.equal(entry.publicId,null);assert.equal(entry.selectedAt,null);
  assert.equal(entry.wasFinalist,false);assert.equal(entry.opportunities,false);assert.equal(entry.milestones.length,0);
 }
 const verification=await api.verifyScholar({data:{publicId:selectedRecord.publicId}});
 assert.equal(verification.valid,false);
 await assert.rejects(api.saveScholarPreferences(student({entryId:"entry",deliveryPreference:"digital"})),{code:"permission-denied"});
 await assert.rejects(api.addMilestone(student({entryId:"entry"})),{code:"permission-denied"});
 const document=await api.prepareRecognitionDocument(admin({entryId:"entry",kind:"letter"}));
 assert.equal(document.record.publicId,selectedRecord.publicId);
});
test("individual releases are private to that result and global hold/reveal resets the exceptions",async()=>{
 const {api,records,audit}=setup({"entries/entry":selectedRecord,"entries/declined":{...selectedRecord,status:"not_selected",publicId:null}});
 await assert.rejects(api.setResultsRelease(reviewer({withheld:false,expectedEpoch:0})),{code:"permission-denied"});
 await assert.rejects(api.setEntryResultsRelease(reviewer({entryId:"entry",visible:true,expectedEpoch:0,fromStatus:"selected"})),{code:"permission-denied"});
 await api.setEntryResultsRelease(admin({entryId:"entry",visible:true,expectedEpoch:0,fromStatus:"selected"}));
 assert.equal((await api.getMyEntry(student({entryId:"entry"}))).entry.status,"selected");
 assert.equal((await api.getMyEntry(student({entryId:"declined"}))).entry.status,"results_pending");
 assert.equal((await api.verifyScholar({data:{publicId:selectedRecord.publicId}})).valid,true);
 await api.setResultsRelease(admin({withheld:true,expectedEpoch:0}));
 assert.equal((await api.getMyEntry(student({entryId:"entry"}))).entry.status,"results_pending");
 assert.equal((await api.verifyScholar({data:{publicId:selectedRecord.publicId}})).valid,false);
 await assert.rejects(api.setResultsRelease(admin({withheld:false,expectedEpoch:0})),{code:"failed-precondition"});
 await api.setResultsRelease(admin({withheld:false,expectedEpoch:1}));
 assert.equal((await api.getMyEntry(student({entryId:"declined"}))).entry.status,"not_selected");
 assert.equal((await api.getMyEntry(student({entryId:"entry"}))).entry.status,"selected");
 await api.setEntryResultsRelease(admin({entryId:"entry",visible:false,expectedEpoch:2,fromStatus:"selected"}));
 assert.equal((await api.getMyEntry(student({entryId:"entry"}))).entry.status,"results_pending");
 assert.equal((await api.getMyEntry(student({entryId:"declined"}))).entry.status,"not_selected");
 assert.equal(records.get("entries/entry").status,"selected");
 assert.equal(audit().filter(a=>a.action.includes("results_")).length,4);
 assert.equal([...records.keys()].filter(k=>k.startsWith("mail/")).length,0);
});
test("finalizing while held does not queue decision mail; a previously revealed finalist does not reveal a new decision",async()=>{
 const initial={...selectedRecord,status:"finalist",publicId:null,applicantEmail:"fiction@example.test",resultReleaseVisible:true,resultReleaseEpoch:0};
 const request={entryId:"entry",fromStatus:"finalist",decision:"select",reviewMethod:"override",overrideReason:"Existing fictional record reviewed."};
 const held=setup({"entries/entry":initial},{mailEnabled:true});
 const res=await held.api.finalizeDecision(admin(request));
 assert.equal(res.resultWithheld,true);assert.equal(held.records.get("entries/entry").status,"selected");
 assert.equal(held.records.get("entries/entry").resultReleaseVisible,null);
 assert.equal([...held.records.keys()].filter(k=>k.startsWith("mail/")).length,0);
 assert.equal((await held.api.getMyEntry(student({entryId:"entry"}))).entry.status,"results_pending");
 const released=setup({"entries/entry":initial,"programSettings/2027":{resultsWithheld:false,resultsReleaseEpoch:1}},{mailEnabled:true});
 await released.api.finalizeDecision(admin(request));
 assert.equal([...released.records.keys()].filter(k=>k.startsWith("mail/")).length,1);
});
test("ineligibility declines also remain hidden and do not queue decision mail while withheld",async()=>{
 const held=setup({"entries/entry":{...record,type:"self",status:"screening",applicantUid:"student",applicantEmail:"fiction@example.test"}},{mailEnabled:true});
 await held.api.setEligibility(admin({entryId:"entry",fromStatus:"screening",eligible:false,notes:"Fictional eligibility test."}));
 assert.equal(held.records.get("entries/entry").status,"not_selected");
 assert.equal((await held.api.getMyEntry(student({entryId:"entry"}))).entry.status,"results_pending");
 assert.equal([...held.records.keys()].filter(k=>k.startsWith("mail/")).length,0);
});
