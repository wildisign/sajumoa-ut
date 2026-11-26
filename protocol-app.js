import {reentryHome} from './reentry-home.js?v=scroll-limit';
import {createStore} from './store.js';
import {hasStartedParticipation,initRemoteSync,restorePersonalLink} from './sync.js';
import {createTabGuard} from './tab-guard.js';
import {isPreviewMode,createPreviewRuntime} from './preview-mode.js';
import {esc,btn,icon,home,modal,phone,payment} from './views.js?v=20261126-review-fixes';
import {VERSION,questions as revisedQuestions,previousQuestions,currentFactors,validateAnswer,routePrompts,reentryRoute,participantQuestions,comparisonUnavailable} from './protocol.js?v=20261126-review-fixes';
import {RESULTS_ORIGIN} from './config.js';
let questions=revisedQuestions;
const routeQuestion=()=>store.session.questionnaireVersion===5?'q-R1':'q-routeThought';
const supported=()=>[5,VERSION].includes(store.session.questionnaireVersion);
async function availableVersion(){
 if(previewMode)return VERSION;
 try{
  const response=await fetch(RESULTS_ORIGIN+'/api/health',{cache:'no-store',signal:AbortSignal.timeout(3000)});
  const data=await response.json();
  return data.ok&&data.questionnaireVersion>=VERSION?VERSION:5;
 }catch{return 5;}
}
const app=document.querySelector('#app'),warning=document.querySelector('#storage-warning');
const previewMode=isPreviewMode(location.search),preview=previewMode?createPreviewRuntime():null,guard=preview?.guard||createTabGuard();
const query=new URLSearchParams(location.search),newRequested=query.has('new');
query.delete('new');
history.replaceState(null,'',location.pathname+(query.size?'?'+query:'')+location.hash);
let store,remote,unsubscribe,screen='welcome',timer,dialog,returnFocus,ready=false,initializing=false;
const taskScreens=['consult','phone','return','home','payment','reentry-home','reentry-modal'];
const validScreens=new Set(['welcome','screening','start','consult','phone','goal','return','home','payment','reentry','reentry-home','reentry-modal','review','thanks','withdrawn',...[...previousQuestions,...revisedQuestions].map(q=>'q-'+q.id)]);
const terminal=()=>['submitted','withdrawn'].includes(store.session.status);
const active=()=>ready&&guard.isOwner&&remote?.status.state!=='conflict';
const question=()=>questions.find(q=>'q-'+q.id===screen);
function study(body,cls=''){return `<section class="study v5 ${cls}"><header class="study-head"><span class="study-brand">사주모아</span><div class="study-head-actions"><span class="study-badge">사용자 테스트</span></div></header><div class="study-body">${body}</div></section>`;}
function action(label='다음',id='next'){return `<div class="page-action">${btn(id,label,'primary')}</div>`;}
function title(num,text){return `<p class="step">${num}</p><h1>${text}</h1>`;}
function scenario(num,heading,situation,task,label){return study(`${title(num,heading)}<section class="scenario"><h2>현재 상황</h2><p>${situation}</p></section><section class="task-instruction"><h2>해 볼 일</h2><p>${task}</p></section><p class="safety">실제 전화 연결이나 결제는 진행되지 않습니다.</p>${screen==='goal'?'<p class="safety">결정하셨다면 화면 위의 ‘판단을 마쳤어요’를 눌러 주세요. 다음 행동을 모르겠다면 ⋮ 메뉴에서 알려 주세요.</p>':''}${action(label)}`);}
const referenceAlts={
 modal:'상담하기. 보유 이용료 0, 이용료 결제. 지금 상담하기는 30초당 1,200이용료, 후불로 상담하기는 30초당 1,600원.',
 payment:'포인트 충전 화면. 보유 포인트 0. 최소 상품 30,000원(VAT 별도), 총 결제금액 33,000원.',
 a:'화면 A. 포인트 30,000 옆에 30,000원(VAT 별도), 하단에 총 결제금액 33,000원.',
 b:'화면 B. 포인트 30,000 옆에 부가세 포함 33,000원, 하단에 상품 금액 30,000원과 부가가치세 3,000원, 총 결제금액 33,000원.'
};
const referenceImage=key=>`<img class="reference-shot" src="./assets/ref-${key==='modal'?'list-modal':key}.webp" alt="${referenceAlts[key]}">`;
function compareImage(key,height){
 const label='화면 '+key.toUpperCase();
 return `<h2 class="compare-tag">${label} - ${key==='a'?'VAT별도':'VAT포함'}</h2>
 <div class="compare-panel" data-compare-image="${key}" style="aspect-ratio:776/${height}">
  <img class="reference-shot" alt="${referenceAlts[key]}" width="776" height="${height}" tabindex="-1" hidden>
  <div class="compare-image-message">
   <p role="status">이미지를 불러오는 중이에요.</p>
   <button type="button" class="compare-image-retry" aria-label="${label} 이미지 다시 불러오기" hidden>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 4v5h-5M20 9a8 8 0 1 0-1 8"/></svg>
   </button>
  </div>
 </div>`;
}
function setupCompareImages(){
 const exposure=store.session.measurement.comparisonExposure ||= {a:'loading',b:'loading',hadFailure:false};
 exposure.a=exposure.b='loading';
 store.session.measurement.comparisonVisited=true;
 function updateAvailability(){
  const available=exposure.a==='loaded'&&exposure.b==='loaded';
  if(available&&store.session.answers.C1===comparisonUnavailable)delete store.session.answers.C1;
  app.querySelector('.ut-options').disabled=!available;
  app.querySelector('[data-action="next"]').disabled=!available;
  app.querySelector('[data-action="compare-unavailable"]').hidden=available||!['a','b'].some(key=>exposure[key]==='failed');
  store.save();
 }
 updateAvailability();
 for(const panel of app.querySelectorAll('[data-compare-image]')){
  const key=panel.dataset.compareImage;
  const message=panel.querySelector('.compare-image-message');
  const statusText=message.querySelector('[role="status"]');
  const retry=message.querySelector('button');
  let attempting=false;

  function loadImage(isRetry){
   if(attempting)return;
   attempting=true;
   exposure[key]='loading';
   updateAvailability();
   panel.setAttribute('aria-busy','true');
   retry.setAttribute('aria-disabled','true');
   statusText.textContent='이미지를 불러오는 중이에요.';
   const previous=panel.querySelector('img');
   const image=previous.cloneNode();
   previous.replaceWith(image);

   function finish(loaded){
    clearTimeout(timeout);
    image.onload=image.onerror=null;
    attempting=false;
    if(!loaded)image.removeAttribute('src');
    if(!panel.isConnected)return;
    exposure[key]=loaded?'loaded':'failed';
    if(!loaded)exposure.hadFailure=true;
    updateAvailability();
    panel.removeAttribute('aria-busy');
    retry.removeAttribute('aria-disabled');
    if(loaded){
     image.hidden=false;
     if(document.activeElement===retry)image.focus({preventScroll:true});
     message.hidden=true;
    }else{
     statusText.textContent='이미지를 불러오지 못했어요.';
     retry.hidden=false;
    }
   }
   const timeout=setTimeout(()=>finish(false),12000);
   image.onload=()=>finish(image.naturalWidth>0);
   image.onerror=()=>finish(false);
   image.src='./assets/ref-'+key+'.webp'+(isRetry?'?retry='+Date.now():'');
  }
  retry.addEventListener('click',()=>loadImage(true));
  loadImage(false);
 }
}
function reference(key){
 if(key==='reentry')return '<figure class="payment-reference"><img class="reference-shot" src="./assets/ref-limited-reentry.webp" alt="과업에서 본 재진입 홈 화면"></figure>';
 if(key==='compare')return `<div class="compare-reference">${compareImage('a',1428)}${compareImage('b',1516)}</div>`;
 if(key==='payment')return `<figure class="payment-reference"><button type="button" class="inline-reference" data-action="expand" data-label="펼쳐보기" aria-label="포인트 충전 화면 펼쳐보기" aria-expanded="false" aria-describedby="payment-description"><span class="shot-top"><img class="reference-shot" src="./assets/ref-payment-top.webp" width="780" height="1650" alt=""></span><span class="shot-rest" hidden aria-hidden="true"><img class="reference-shot" src="./assets/ref-payment-rest.webp" width="780" height="1392" alt=""></span><span class="shot-toggle">펼쳐보기</span></button><figcaption class="screenreader-only" id="payment-description">${referenceAlts.payment}</figcaption></figure>`;
 return `<figure class="reference-box ${key}"><div class="reference-window">${referenceImage(key)}</div>${key==='payment'?btn('expand','펼쳐보기','expand-button'):''}</figure>`;
}
function options(q){const a=store.session.answers;
 if(q.type==='text')return `<label class="screenreader-only" for="answer">${esc(q.prompt)}</label><textarea id="answer" data-answer="${q.id}" maxlength="20000" placeholder="${q.placeholder||'자유롭게 적어 주세요.'}" ${a[q.id]===q.unknown?'disabled':''}>${a[q.id]===q.unknown?'':esc(a[q.id]||'')}</textarea><label class="ut-option"><input type="checkbox" data-unknown="${q.id}" ${a[q.id]===q.unknown?'checked':''}>${q.unknown}</label>`;
 if(q.type==='factors')return `<p class="answer-help">중요한 요소를 최대 2개 골라 주세요. 떠오르는 요소가 없으면 다음으로 넘어가도 돼요.</p>${currentFactors.map(([id,l])=>`<label class="ut-option"><input type="checkbox" data-factor="${id}" ${a.F1?.includes(id)?'checked':''}>${l}</label>`).join('')}<div ${a.F1?.includes('other')?'':'hidden'} id="other-field"><label for="other">기타 내용을 적어 주세요.</label><textarea id="other" maxlength="20000" data-answer="F1Other">${esc(a.F1Other||'')}</textarea></div>`;
 return `<fieldset class="ut-options" ${q.id==='C1'?'disabled':''}><legend class="screenreader-only">${esc(q.prompt)}</legend>${q.options.filter(l=>l!==comparisonUnavailable).map(l=>`<label class="ut-option"><input type="radio" name="${q.id}" data-answer="${q.id}" value="${esc(l)}" ${a[q.id]===l?'checked':''}>${esc(l)}</label>`).join('')}</fieldset>${q.id==='C1'?'<p class="safety">두 이미지를 불러온 뒤 선택할 수 있어요. 이미지가 보이지 않으면 다시 불러오거나 확인하지 못한 것으로 기록하고 넘어갈 수 있어요.</p><button type="button" class="secondary spaced" data-action="compare-unavailable" hidden>이미지를 확인하지 못했어요 - 다음으로</button>':''}`;
}
function finalFeedback(q){
 return study(`${title(q.number+' · 선택 질문',esc(q.title))}<label class="question-prompt" for="feedback">${esc(q.prompt)}</label><textarea id="feedback" data-answer="feedback" maxlength="20000">${esc(store.session.answers.feedback||'')}</textarea><p class="safety">의견이 없으면 바로 제출해 주세요.</p><p class="form-error" id="question-error" role="alert"></p>${action('답변 제출하기','submit')}`,'question-page');
}
function questionnaire(q){if(q.id==='routeThought')q={...q,prompt:routePrompts[reentryRoute(store.session)]};return study(`${q.reference?reference(q.reference):''}<section class="question-content">${title(q.number+' · 질문',esc(q.title))}<p class="question-prompt">${esc(q.prompt)}</p>${options(q)}${q.reason?`<label class="reason-label" for="reason">${esc(q.reason)} <span>선택</span></label><textarea id="reason" maxlength="20000" data-answer="${q.id}Reason">${esc(store.session.answers[q.id+'Reason']||'')}</textarea>`:''}<p class="form-error" id="question-error" role="alert"></p></section>${action(q.id==='P2'?'다음 상황으로':'다음')}`,'question-page');}
function reentryModal(){return `${reentryHome()}<div class="modal-backdrop"><section class="consult-modal tobe" role="dialog" aria-modal="true" aria-labelledby="consult-title"><h1 class="modal-title" id="consult-title">상담하기</h1>${btn('close','닫기','modal-close',false,icon('close'))}<div class="consult-profile"><div class="portrait"></div><strong>서가비 선생님</strong></div><div class="balance-row"><div class="balance-copy">보유 포인트<strong>0P</strong></div>${btn('tobe-charge','포인트 충전','pay-entry')}</div><div class="modal-divider"></div><div class="consult-body"><h2>전화 상담</h2><div class="rate-box"><span><strong>1,200P</strong> / 30초</span><small>약 0분 상담 가능</small></div>${btn('tobe-call','전화 상담하기','consult-now')}<div class="postpaid-secondary"><strong>후불 전화 상담</strong><span>1,600원 / 30초</span><p>안내에 따라 상담사 고유번호 223번을 입력해 주세요.</p>${btn('postpaid','후불 전화 상담','consult-postpaid',true)}</div></div></section></div>`;}
function progressMenuButton(className){
 return btn('menu','테스트 진행 메뉴',className,false,'<span class="progress-menu-dots" aria-hidden="true"></span>');
}
const isDecisionTask=()=>['return','home','payment'].includes(screen);
function controls(){return `<nav class="test-controls-bar" aria-label="테스트 진행"><span>사용자 테스트</span>${isDecisionTask()?btn('task-done','판단을 마쳤어요','decision-done'):''}${progressMenuButton('session-tools')}</nav>`;}
function updateFooterFade(){
 const footer=app.querySelector('.v5 .page-action:last-child');
 if(!footer)return;
 const remaining=footer.parentElement.getBoundingClientRect().bottom-footer.getBoundingClientRect().bottom;
 const opacity=remaining<=1?0:Math.min(1,remaining/96);
 footer.style.setProperty('--footer-fade',String(opacity));
}
window.addEventListener('scroll',updateFooterFade,{passive:true});
window.addEventListener('resize',updateFooterFade);
new ResizeObserver(updateFooterFade).observe(app);
function render(){closeDialog(false);clearTimeout(timer);document.body.classList.toggle('has-test-controls',taskScreens.includes(screen));
 const q=question();if(q)app.innerHTML=q.id==='feedback'?finalFeedback(q):questionnaire(q);else switch(screen){
 case 'welcome':app.innerHTML=study(`${title('01 · 안내','참여 안내')}<p>사주모아에서 상담이 끝난 뒤의 화면을 살펴보는 테스트입니다.</p><div class="intro-section"><h2>실제 전화·결제는 진행되지 않아요</h2><p>화면의 버튼을 눌러도 실제로 전화가 연결되거나 결제되지 않습니다.</p></div><div class="intro-section"><h2>평소처럼 답해 주세요</h2><p>정답은 없습니다. 평소라면 어떻게 할지 답해 주세요. 모르는 내용은 모른다고 답하셔도 됩니다.</p></div><div class="intro-section"><h2>${previewMode?'미리보기 답변은 저장되지 않아요':'답변은 익명으로 저장돼요'}</h2><p>${previewMode?'입력 내용은 이 창에서만 유지되며 전송되지 않습니다.':'선택과 작성한 답변은 익명 참여번호와 함께 저장됩니다.'}</p></div>${previewMode?'':'<p class="safety">다른 브라우저에서 계속하려면 테스트 진행 메뉴에서 ‘내 참여 이어하기 링크’를 복사해 열어 주세요.</p>'}${action('안내를 확인했어요')}`);break;
 case 'screening':app.innerHTML=study(`${title('02 · 질문','시작 전 질문')}${[['interest','운세 상담에 관심이 있나요?',['관심 있어요','별로 관심 없어요']],['used','사주모아를 써본 적이 있나요?',['써본 적 있어요','써본 적 없어요']]].map(([key,prompt,opts])=>`<fieldset class="screening-group"><legend>${prompt}</legend>${opts.map(l=>`<label class="ut-option"><input type="radio" name="${key}" data-screening="${key}" value="${l}" ${store.session.screening[key]===l?'checked':''}>${l}</label>`).join('')}</fieldset>`).join('')}<p id="question-error" class="form-error" role="alert"></p>${action()}`);break;
 case 'start':app.innerHTML=scenario('03-1 · 상담 체험','서가비 선생님과<br>상담하려고 합니다','사주모아에 가입해 혜택으로 받은<br>10,000포인트를 보유하고 있습니다.','다음 화면에서 서가비 선생님과 상담을 시작해 주세요.','시작하기');break;
 case 'consult':app.innerHTML=modal(false);break;
 case 'phone':app.innerHTML=phone();timer=setTimeout(()=>{if(active()&&screen==='phone')go('goal');},2000);break;
 case 'goal':app.innerHTML=scenario('04-1 · 통화 후 이용','통화가 끝나<br>앱으로 돌아왔습니다','기본 제공 포인트를 모두 사용해<br>상담 통화가 종료되었습니다.','화면을 살펴본 뒤, 추가로 상담받을지 결정해 주세요.','계속 진행하기');break;
 case 'return':app.innerHTML=modal(true);break;
 case 'home':app.innerHTML=home();break;
 case 'payment':app.innerHTML=payment();break;
 case 'reentry':app.innerHTML=scenario('08-1 · 새로운 상황','잠시 뒤, 앱에<br>다시 들어왔습니다','앱을 잠시 나갔다가 다시 들어왔습니다.<br>이전에 상담한 서가비 선생님에게 더 물어보고 싶은 내용이 생겼습니다.','서가비 선생님과 다시 상담하려면 어떻게 할지 화면에서 진행해 주세요.','계속 진행하기');break;
 case 'reentry-home':app.innerHTML=reentryHome();break;
 case 'reentry-modal':app.innerHTML=reentryModal();break;
 case 'review':app.innerHTML=finalFeedback(questions.find(item=>item.id==='feedback'));break;
 case 'thanks':app.innerHTML=study(`<h1 id="completion-title" aria-live="polite">답변을 저장하고 있습니다.</h1><p id="save-status" role="status" aria-live="polite"></p><p id="save-detail" class="muted"></p>${btn('retry','저장 다시 시도','secondary')}<details id="save-diagnostics" hidden><summary>저장 오류 기록 보기</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere"></pre></details><footer class="completion-actions" hidden>${btn('followup','후속 참여 희망','primary')}${btn('share-study','테스트 공유','secondary')}${btn('new-person','새 참여 시작','secondary')}<span class="completion-message" role="status"></span></footer>`,'thanks-page');break;
 case 'resume':app.innerHTML=study(`${title('진행 기록',terminal()?'새로 참여하시겠어요?':'이어서 진행할까요?')}<p>이 브라우저에 이전 참여 기록이 저장되어 있습니다. 새 참여를 시작해도 이전 기록은 유지됩니다.</p>${terminal()?'':action('이어서 하기','resume')}${btn('new-person','새 참여 시작','secondary spaced')}`);break;
 case 'paused':app.innerHTML=study(`<h1>참여를 중단했습니다.</h1><p>${previewMode?'이 창에서 이어서 진행할 수 있습니다.':'지금 보고 있는 개인 링크로 다시 열면 이어서 진행할 수 있습니다.'}</p>${action('이어서 하기','resume')}`);break;
 case 'previous-version':app.innerHTML=study(`${title('진행 기록','테스트가 업데이트됐어요')}<p>새 질문에 답하려면 처음부터 시작해 주세요.</p>${action('새 참여 시작','new-person')}`);break;
 case 'withdrawn':app.innerHTML=study('<h1>참여해 주셔서 감사합니다.</h1><p>참여를 종료했습니다.</p>'+btn('new-person','새 참여 시작','secondary spaced'));break;
 default:app.innerHTML=study('<h1>진행 상태를 확인해 주세요.</h1>');}
 if(taskScreens.includes(screen))app.insertAdjacentHTML('beforeend',controls());
 else if(!['welcome','thanks','withdrawn','paused','resume','previous-version'].includes(screen))app.querySelector('.study-head-actions')?.insertAdjacentHTML('beforeend',progressMenuButton('study-menu'));
 if(['consult','return','reentry-modal'].includes(screen)){const bg=app.querySelector('.app-shell');bg.inert=true;bg.setAttribute('aria-hidden','true');}
 if(screen==='payment')schedulePaymentPrompt();
 if(q?.reference==='compare')setupCompareImages();
 app.focus({preventScroll:true});status();updateFooterFade();}
function save(){store.save();status();}
function log(action,label=action){
 if(supported())store.log(screen==='previous-version'?'resume':screen,label||action,{action});
}
let questionScreens;
function useVersion(){questions=participantQuestions(store.session);questionScreens=['screening',...questions.map(q=>'q-'+q.id)];}
function previousQuestion(){
 const index=questionScreens.indexOf(screen==='review'?'q-feedback':screen);
 return index>0?questionScreens[index-1]:null;
}
function finishedTask(entry){
 const s=store.session, first=questionScreens.indexOf(entry);
 if(s.measurement[entry==='q-A1'?'firstTaskFinished':'reentryTaskFinished'])return true;
 const reached=id=>id==='review'||questionScreens.indexOf(id)>=first;
 return reached(screen)||reached(s.screen)||s.events.some(e=>reached(e.screen))||
  questions.slice(first-1).some(q=>Object.hasOwn(s.answers,q.id));
}
function skipFinishedTask(target){
 if(target==='q-F1')return 'q-V1';
 if(target==='q-findDifficulty'&&!questionScreens.includes(target))return 'q-C1';
 if(['start','consult','phone','goal','return','home','payment'].includes(target)&&finishedTask('q-A1'))return 'q-A1';
 if(['reentry','reentry-home','reentry-modal'].includes(target)&&finishedTask(routeQuestion()))return routeQuestion();
 return target;
}
function go(next){
 useVersion();
 next=skipFinishedTask(next);
 if(next==='q-A1')store.session.measurement.firstTaskFinished=true;
 if(next===routeQuestion())store.session.measurement.reentryTaskFinished=true;
 const reference=question()?.reference;
 const preserve=reference&&questions.find(q=>'q-'+q.id===next)?.reference===reference;
 const listForModal={'return':'home','reentry-modal':'reentry-home'};
 const sameList=listForModal[next]===screen||listForModal[screen]===next;
 const offset=preserve||sameList?scrollY:0;
 screen=next;store.setScreen(next);
 history.pushState({screen},'',location.href);
 render();
 window.scrollTo(0,offset);
}
function error(message){const e=document.querySelector('#question-error');if(e){e.textContent=message;e.tabIndex=-1;e.focus();}}
function status(){
 if(!remote)return;
 const s=remote.status;
 const fragment=remote.linkFragment;
 if(fragment&&location.hash!==fragment)history.replaceState(history.state,'',location.pathname+location.search+fragment);
 warning.hidden=previewMode||(!store.error&&!s.queueError);
 warning.textContent='임시 저장을 완료하지 못했습니다. 제출 후 저장 상태를 확인해 주세요.';
 if(s.state==='conflict'){ready=false;closeDialog(false);clearTimeout(timer);app.innerHTML=study('<h1>다른 창의 기록을 확인해 주세요.</h1><p>다른 브라우저에서 기록이 바뀌었습니다. 이 페이지를 새로고침하면 마지막으로 저장한 화면을 열 수 있습니다.</p>');return;}
 const heading=document.querySelector('#completion-title');
 if(!heading)return;
 const complete=previewMode||s.state==='saved';
 const failed=s.state==='error';
 heading.textContent=complete?'참여해 주셔서 감사합니다.':failed?'답변을 아직 전송하지 못했습니다.':'답변을 저장하고 있습니다.';
 const diagnostics=s.diagnostics||[];
 const last=diagnostics.at(-1);
 const messages={
  TIMEOUT:'저장 확인에 12초 이상 걸렸습니다.',
  'NO-RESPONSE':'이 브라우저가 저장 서버의 응답을 받지 못했습니다.',
  'HTTP-400':'서버가 답변 또는 진행 기록의 형식을 확인하지 못했습니다.',
  'HTTP-413':'전송할 기록이 저장 용량 제한을 넘었습니다.',
  'INVALID-ACK':'서버 응답에서 이번 답변의 저장 완료를 확인하지 못했습니다.'
 };
 const panel=document.querySelector('#save-diagnostics');
 panel.hidden=!failed||!last;
 if(failed&&last)panel.querySelector('pre').textContent=diagnostics.map(row=>JSON.stringify(row)).join('\n');
 const why=messages[last?.code]||(last?.http>=500?'저장 서버에서 요청을 처리하지 못했습니다.':'저장 요청이 완료되지 않았습니다.');
 document.querySelector('#save-detail').textContent=previewMode?'미리보기 답변은 저장·전송되지 않습니다.':complete?'':failed?why+' 이 창에서 저장을 다시 시도해 주세요. 반복되면 오류 기록을 진행자에게 알려 주세요.':'저장 완료까지 이 창을 유지해 주세요.';
 document.querySelector('[data-action="retry"]').hidden=!failed;
 document.querySelector('.completion-actions').hidden=!complete;
}
const paymentPromptDelay=5000;
function schedulePaymentPrompt(){
 clearTimeout(timer);
 if(document.hidden||dialog||store.session.measurement.paymentPromptSeen)return;
 timer=setTimeout(()=>{
  if(!active()||screen!=='payment'||document.hidden||dialog)return;
  store.session.measurement.paymentPromptSeen=true;save();
  openDialog(`<h2>이번 과업은 충전 화면까지예요</h2><p>결제할 필요는 없어요. 다음 질문에서 방금 본 화면에 대한 생각을 들려주세요.</p>${btn('task-done','다음 질문으로','primary')}${btn('dialog-close','계속 살펴보기','secondary')}`,app.querySelector('.decision-done'));
 },paymentPromptDelay);
}
document.addEventListener('visibilitychange',()=>{if(screen==='payment')schedulePaymentPrompt();});
function closeDialog(focus=true){if(!dialog)return;dialog.remove();dialog=null;app.inert=false;app.removeAttribute('aria-hidden');document.body.classList.remove('reference-open');if(focus&&returnFocus?.isConnected)returnFocus.focus({preventScroll:true});returnFocus=null;if(focus&&screen==='payment')schedulePaymentPrompt();}
function openDialog(html,trigger,dismissOnBackdrop=false){returnFocus=trigger;dialog=document.createElement('div');dialog.className='reference-backdrop';dialog.innerHTML=`<section class="reference-dialog" role="dialog" aria-modal="true" aria-labelledby="progress-dialog-title">${html}</section>`;dialog.querySelector('h2').id='progress-dialog-title';if(dismissOnBackdrop){
 let startedOutside=false;
 dialog.addEventListener('pointerdown',event=>{startedOutside=event.target===dialog;});
 dialog.addEventListener('click',event=>{if(startedOutside&&event.target===dialog)closeDialog();});
 }
 document.body.append(dialog);app.inert=true;app.setAttribute('aria-hidden','true');document.body.classList.add('reference-open');dialog.querySelector('button')?.focus();}
function menu(trigger){
 const decisionTask=isDecisionTask();
 const reentryTask=screen.startsWith('reentry-');
 const reentryReached=screen==='reentry-modal';
 const contextActions=[];
 if(previousQuestion())contextActions.push(btn('previous-question','이전 질문으로','secondary'));
 if(decisionTask||reentryTask){
  contextActions.push(reentryReached
   ?btn('reentry-done','질문으로 이동','secondary spaced')
   :btn('help','다음 행동을 모르겠어요','secondary spaced'));
 }
 openDialog(`<div class="progress-menu-heading"><h2>테스트 진행</h2>${btn('dialog-close','테스트 진행 메뉴 닫기','progress-menu-close',false,'<span aria-hidden="true">×</span>')}</div>${contextActions.join('')}
  ${previewMode?'':btn('copy-resume','내 참여 이어하기 링크 복사','secondary spaced')}
  ${btn('pause-participation','참여 중단하기','secondary spaced')}
  ${previewMode?'':'<p class="participation-note">개인 링크를 열면 다른 브라우저에서도 내 답변을 이어갈 수 있습니다. 본인만 사용해 주세요.</p>'}`,trigger,true);
}
async function copyResumeLink(button){
 button.disabled=true;
 const saved=await remote.flush();
 if(saved.state!=='saved'){button.disabled=false;button.textContent='저장 후 다시 복사';return;}
 const link=location.origin+location.pathname+remote.linkFragment;
 try{await navigator.clipboard.writeText(link);button.textContent='링크를 복사했어요';}
 catch{const field=document.createElement('input');field.readOnly=true;field.value=link;field.setAttribute('aria-label','내 참여 이어하기 링크');button.after(field);field.select();}
 button.disabled=false;
}
const publicStudyURL='https://wildisign.github.io/sajumoa-ut/';
async function shareStudy(trigger){
 const message=app.querySelector('.completion-message');
 try{
  await navigator.clipboard.writeText(publicStudyURL);
  message.textContent='테스트 링크를 복사했어요.';
 }catch{
  openDialog('<h2>테스트 링크 복사</h2><label for="public-study-link">링크를 선택해 복사해 주세요.</label><input id="public-study-link" readonly>'+btn('dialog-close','닫기','secondary'),trigger,true);
  const field=dialog.querySelector('input');
  field.value=publicStudyURL;field.select();
  try{if(document.execCommand('copy')){closeDialog();message.textContent='테스트 링크를 복사했어요.';}}catch{}
 }
}
function openFollowup(trigger){
 openDialog(`<h2>이메일을 입력해 주세요</h2><form class="followup-form">
 <p>후속 테스트 참여를 희망하시면 연락받을 이메일을 남겨 주세요. 연구 진행자가 참여 기록과 함께 확인합니다.</p>
 <label for="followup-email">이메일 주소</label><input id="followup-email" type="email" autocomplete="email" inputmode="email" maxlength="254" required placeholder="name@example.com">
 <p class="form-error" role="alert"></p><button type="submit" class="primary">후속 참여 신청</button>${btn('dialog-close','취소','secondary')}</form>`,trigger,true);
 const form=dialog.querySelector('form');
 form.querySelector('input').focus();
 form.onsubmit=async event=>{
  event.preventDefault();
  const submit=form.querySelector('[type=submit]');
  if(submit.disabled)return;
  submit.disabled=true;
  try{
   if(!previewMode){
    const response=await fetch(RESULTS_ORIGIN+'/api/sessions/followup',{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({id:store.session.id,writeKey:remote.linkFragment.split('.').pop(),email:form.querySelector('input').value.trim()}),signal:AbortSignal.timeout(12000)});
    const result=await response.json();if(!response.ok||!result.ok)throw new Error(result.error||'신청을 저장하지 못했습니다.');
   }
   if(!form.isConnected)return;
   closeDialog();
   app.querySelector('.completion-message').textContent=previewMode?'미리보기에서는 이메일을 저장하지 않습니다.':'후속 참여 신청을 받았어요.';
  }catch(err){form.querySelector('[role=alert]').textContent=err instanceof TypeError||err.name==='TimeoutError'?'연결을 확인하고 다시 신청해 주세요.':err.message;}
  finally{submit.disabled=false;}
 };
}
function next(){
 const q=question();
 if(q){
  if(q.id==='C1'&&store.session.answers.C1!==comparisonUnavailable){
   const exposure=store.session.measurement.comparisonExposure;
   if(exposure?.a!=='loaded'||exposure?.b!=='loaded'){error('두 이미지를 확인한 뒤 선택해 주세요.');return;}
  }
  if(q.type==='factors')store.session.answers.F1=(store.session.answers.F1||[]).filter(id=>currentFactors.some(([key])=>key===id));
  const m=validateAnswer(q,store.session.answers);if(m){error(m);return;}
  if(q.id==='P1')store.recordPriceAnswer();
  log('question-complete',q.id+' 답변 완료');
  if(q.id==='P2'){go('reentry');return;}
  const i=questions.indexOf(q);go(i===questions.length-1?'review':'q-'+questions[i+1].id);return;
 }
 const mapping={welcome:'screening',screening:'start',start:'consult',goal:'return',reentry:'reentry-home'};
 if(screen==='screening'&&(!store.session.screening.interest||!store.session.screening.used)){error('두 질문에 모두 답해 주세요.');return;}
 if(mapping[screen])go(mapping[screen]);
}
function taskPoint(event){
 const target=event.target;
 if(!event.detail||dialog||!taskScreens.includes(screen)||target===app||!app.contains(target)||target.closest('.test-controls-bar'))return null;
 const rect=target.getBoundingClientRect();
 if(!rect.width||!rect.height)return null;
 const path=[];
 for(let node=target;node!==app;node=node.parentElement)path.unshift(Array.prototype.indexOf.call(node.parentElement.children,node));
 const fraction=n=>Math.round(Math.max(0,Math.min(1,n))*10000)/10000;
 return {version:1,...(isDecisionTask()?{layout:'decision'}:{}),view:screen.startsWith('reentry-')?screen+'-limited':['consult','return','home'].includes(screen)?screen+'-list':screen,path:path.join('.'),u:fraction((event.clientX-rect.left)/rect.width),v:fraction((event.clientY-rect.top)/rect.height)};
}
document.addEventListener('click',e=>{
 if(!active()||e.target.closest('.reconnect-card .card-close'))return;
 const b=e.target.closest('button[data-action]');
 if(screen==='thanks'){
  if(b?.dataset.action==='followup'){openFollowup(b);return;}
  if(b?.dataset.action==='share-study'){void shareStudy(b);return;}
  if(b?.dataset.action==='dialog-close'){closeDialog();return;}
 }
 const point=taskPoint(e);
 if(!b||b.disabled){
  if(point)store.log(screen,(e.target.closest('[aria-label]')?.getAttribute('aria-label')||e.target.textContent?.trim().slice(0,45)||'화면 여백'),{action:'surface-tap',inert:true,point});
  return;
 }
 const a=b.dataset.action;
 if(point)store.log(screen,b.dataset.label||a,{action:a,inert:b.getAttribute('aria-disabled')==='true',point});
 else log(a,b.dataset.label);
 if(a==='copy-resume'){void copyResumeLink(b);return;}
 if(['return','home'].includes(screen)&&b.closest('.app-shell,.consult-modal'))store.firstAction(b.dataset.label);
 if(b.getAttribute('aria-disabled')==='true')return;
 if(a==='next'){
  if(screen==='welcome'){
   store.session.participationStartedAt ||= new Date().toISOString();
   next();
   void remote.flush();
  }else next();
 }else if(a==='menu')menu(b);else if(a==='dialog-close')closeDialog();
 else if(a==='previous-question'&&previousQuestion())go(previousQuestion());
 else if(a==='compare-unavailable'&&screen==='q-C1'){
  store.session.answers.C1=comparisonUnavailable;
  delete store.session.answers.C1Reason;
  save();next();
 }
 else if(a==='expand'){
  const expanded=b.getAttribute('aria-expanded')!=='true';
  const label=expanded?'접기':'펼쳐보기';
  b.setAttribute('aria-expanded',String(expanded));b.setAttribute('aria-label','포인트 충전 화면 '+label);
  b.dataset.label=label;b.querySelector('.shot-toggle').textContent=label;
  b.querySelector('.shot-rest').hidden=!expanded;
 }
 else if(a==='task-done'||a==='help'){
  const reentry=screen.startsWith('reentry-');
  const key=reentry?'reentryHelpRequested':a==='help'?'helpRequested':'decisionComplete';
  store.session.measurement[key]=true;
  save();go(reentry?routeQuestion():'q-A1');
 }
 else if(a==='reentry-done'||a==='tobe-charge'||a==='tobe-call'){
  store.session.measurement.reentryCompleted=true;
  save();go(routeQuestion());
 }
 else if(a==='consult-now'&&screen==='consult')go('phone');else if(a==='end-call')go('goal');
 else if(a==='close')go(screen==='reentry-modal'?'reentry-home':'home');
 else if(a==='reconnect'||(a==='reopen'&&screen==='reentry-home')){store.session.measurement.reentryAction=a;save();go('reentry-modal');}
 else if(a==='reopen'){store.returnToModal();go('return');}
 else if(a==='modal-payment'||a==='tab-coins'){if(screen.startsWith('reentry-'))go(routeQuestion());else{store.arrive(a==='modal-payment'?'modal_payment':'bottom_tab');go('payment');}}
 else if(a==='tab-home')go(screen==='reentry-home'?'reentry-home':'home');
 else if(a==='submit'){const missing=questions.find(q=>validateAnswer(q,store.session.answers));if(missing){go('q-'+missing.id);error('제출하기 전에 답변을 확인해 주세요.');return;}store.recordPriceAnswer();store.submit(store.session.answers);go('thanks');void remote.flush();}
 else if(a==='retry')void remote.flush();
 else if(a==='pause-participation'){
  store.pause(screen,'참가자가 참여 중단 선택');
  screen='paused';
  history.replaceState({screen},'',location.href);
  render();
  window.scrollTo(0,0);
  void remote.flush();
 }
 else if(a==='resume'){
  if(store.session.status==='paused')store.resume();
  go(validScreens.has(store.session.screen)?store.session.screen:'welcome');
 }
 else if(a==='new-person'){
  if(!terminal()&&supported()&&hasStartedParticipation(store.session))store.withdraw(store.session.screen,'새 참여 시작');
  startNew();
 }
 else if(a==='preview-restart'&&preview){preview.reset();startNew();}
});
document.addEventListener('input',e=>{if(active()&&e.target.matches('textarea[data-answer]')){store.session.answers[e.target.dataset.answer]=e.target.value;save();}});
document.addEventListener('change',e=>{if(!active())return;const n=e.target;if(n.dataset.screening){store.session.screening[n.dataset.screening]=n.value;save();return;}
 if(n.dataset.answer&&n.type==='radio'){store.session.answers[n.dataset.answer]=n.value;log('answer-select',n.dataset.answer+': '+n.value);save();}
 if(n.dataset.unknown){const q=question();store.session.answers[q.id]=n.checked?q.unknown:'';save();const y=scrollY;render();scrollTo(0,y);}
 if(n.dataset.factor){let values=Array.isArray(store.session.answers.F1)?store.session.answers.F1.filter(id=>currentFactors.some(([key])=>key===id)):[];if(n.checked){values.push(n.dataset.factor);if(values.length>2){n.checked=false;error('최대 2가지까지 선택할 수 있습니다.');return;}}else values=values.filter(v=>v!==n.dataset.factor);store.session.answers.F1=values;if(!values.includes('other'))delete store.session.answers.F1Other;save();const y=scrollY;render();scrollTo(0,y);}});
document.addEventListener('keydown',e=>{
 const scope=dialog||app.querySelector('.modal-backdrop > .consult-modal:not([aria-hidden])');
 if(!scope||(!dialog&&question()))return;
 if(e.key==='Escape'&&dialog){e.preventDefault();closeDialog();return;}
 if(e.key!=='Tab')return;
 const list=[...scope.querySelectorAll('button:not([disabled]),input:not([disabled]),[tabindex="0"]')].filter(n=>n.getAttribute('aria-disabled')!=='true');
 if(!dialog)list.push(...app.querySelectorAll('.test-controls-bar button'),...document.querySelectorAll('[data-action="preview-restart"]'));
 const first=list[0],last=list.at(-1);
 if(e.shiftKey&&(document.activeElement===first||!list.includes(document.activeElement))){e.preventDefault();last?.focus();}
 else if(!e.shiftKey&&(document.activeElement===last||!list.includes(document.activeElement))){e.preventDefault();first?.focus();}
});
window.addEventListener('popstate',e=>{if(!active()||terminal()||store.session.status==='paused'||!validScreens.has(e.state?.screen))return;screen=skipFinishedTask(e.state.screen);if(screen!==e.state.screen)history.replaceState({screen},'',location.href);store.setScreen(screen);render();});
function connect(){
 remote=preview?preview.createRemote():initRemoteSync(store,{
  canCapture:()=>ready&&guard.isOwner&&supported()&&hasStartedParticipation(store.session),
  shouldUpload:hasStartedParticipation
 });
 unsubscribe=remote.subscribe(status);
 if(remote.linkFragment)void remote.flush();
}
async function startNew(){
 unsubscribe?.();remote?.dispose();
 if(preview){preview.reset();store=preview.createStore();}else store.newSession();
 history.replaceState({screen},'',location.pathname+location.search);
 store.session.participationStartedAt=null;
 store.session.questionnaireVersion=await availableVersion();
 useVersion();store.session.screen='welcome';
 store.save();
 connect();
 go('welcome');
}
async function init(){
 if(initializing||ready)return;
 initializing=true;
 try{
  let sameTab=false;try{sameTab=!!sessionStorage.getItem('sajumoaut.active.v1');}catch{}
  const linked=!preview&&location.hash.startsWith('#resume');
  const restored=linked?await restorePersonalLink(location.hash):null;
  if(!guard.isOwner)return;
  store=preview?preview.createStore():createStore({resumeSession:restored});
  if(store.restored&&!linked&&!hasStartedParticipation(store.session)&&store.session.participationStartedAt===undefined)store.newSession();
  if(!store.restored){
   store.session.participationStartedAt=null;
   store.session.questionnaireVersion=await availableVersion();
   store.session.screen='welcome';
   store.save();
  }
  useVersion();ready=true;
  if(!supported())screen='previous-version';
   else if(terminal()&&!linked&&newRequested)screen='resume';
   else if(store.session.status==='submitted')screen='thanks';
  else if(store.session.status==='withdrawn')screen='withdrawn';
  else if(!hasStartedParticipation(store.session))screen='welcome';
  else if(store.restored&&(store.session.status==='paused'||(!linked&&(!sameTab||newRequested))))screen='resume';
  else screen=validScreens.has(store.session.screen)?skipFinishedTask(store.session.screen):'welcome';
  connect();
  render();
  history.replaceState({screen},'',location.href);
 }catch(err){
  ready=false;
  app.innerHTML=study('<h1>참여 기록을 열 수 없습니다.</h1><p>'+esc(err.message)+'</p>'+action('다시 시도','retry-link'));
  app.querySelector('[data-action="retry-link"]').onclick=()=>location.reload();
 }finally{initializing=false;}
}
if(previewMode){
 document.body.classList.add('preview-mode');
 const banner=document.createElement('aside');
 banner.className='preview-banner';
 banner.setAttribute('aria-label','미리보기 안내');
 banner.innerHTML=`<div><strong>미리보기 · 기록 저장 안 함</strong><small>실제 참가자 기록에 반영되지 않아요.</small></div>${btn('preview-restart','처음부터 다시')}`;
 document.body.prepend(banner);
}
guard.subscribe(s=>{if(!s.isOwner&&ready){ready=false;clearTimeout(timer);closeDialog(false);app.innerHTML=study('<h1>한 창에서 진행해 주세요.</h1><p>다른 창에서 테스트가 진행 중입니다. 해당 창을 닫고 새로고침해 주세요.</p>');}else if(s.isOwner&&!ready)void init();});
if(await guard.acquire())await init();else app.innerHTML=study('<h1>한 창에서 진행해 주세요.</h1>');
