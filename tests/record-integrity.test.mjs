import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore,SESSIONS_KEY} from '../store.js';
const memory=()=>{const data=new Map();return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v))};};
const setup=()=>{const localStorage=memory(),sessionStorage=memory();return {localStorage,sessionStorage,store:createStore({localStorage,sessionStorage})};};

test('initial price response survives later edits, reload, and a new participant',()=>{
 const {store,localStorage,sessionStorage}=setup();const id=store.session.id;
 store.session.answers.P1='30,000';store.recordPriceAnswer();
 store.session.measurement.comparisonVisited=true;
 store.session.answers.P1='33,000';store.recordPriceAnswer();
 const restored=createStore({localStorage,sessionStorage});
 assert.equal(restored.session.answerAudit.P1.firstValue,'30,000');
 assert.equal(restored.session.answerAudit.P1.revisions.at(-1).value,'33,000');
 assert.equal(restored.session.answerAudit.P1.revisions.at(-1).context,'after_comparison');
 const previous=JSON.parse(JSON.stringify(restored.session));restored.newSession();
 assert.notEqual(restored.session.id,id);assert.deepEqual(JSON.parse(localStorage.getItem(SESSIONS_KEY)).find(r=>r.id===id),previous);
});

test('past answers are explicitly unknown rather than retroactively claimed as initial',()=>{
 const {store}=setup();store.session.answers.P1='33,000';
 store.log('q-P1','P1 답변 완료',{action:'question-complete'});store.recordPriceAnswer();
 assert.equal(store.session.answerAudit.P1.source,'legacy_unknown');
 assert.equal(store.session.answerAudit.P1.firstValue,null);
});

test('bounded edit history retains the first answer and full edit count',()=>{
 const {store}=setup();store.session.answers.P1='initial';store.recordPriceAnswer();
 for(let i=0;i<8;i++){store.session.answers.P1='edit-'+i;store.recordPriceAnswer();}
 assert.equal(store.session.answerAudit.P1.firstValue,'initial');
 assert.equal(store.session.answerAudit.P1.revisionCount,8);
 assert.equal(store.session.answerAudit.P1.revisions.length,5);
 assert.equal(store.session.answerAudit.P1.revisions.at(-1).value,'edit-7');
});
