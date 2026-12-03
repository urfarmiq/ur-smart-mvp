import { createClient } from './supabase-client.mjs';
import { withDeadline } from './request-deadline.mjs';
const supabase=createClient('https://ynsmhtsktbubxfhsekjq.supabase.co','sb_publishable_gvGYG-BLNBQbA8JsXy9lag_9c6QwSWc');
const $=id=>document.getElementById(id),email=$('email'),password=$('password'),fullName=$('fullName'),confirmPassword=$('confirmPassword'),msg=$('msg'),form=$('loginForm'),buttons=[...document.querySelectorAll('button')];
let busy=false,signupMode=false;
const say=text=>{msg.textContent=text;};
const setBusy=value=>{busy=value;for(const button of buttons)button.disabled=value;};
const openDashboard=()=>{password.value='';confirmPassword.value='';say('تم تسجيل الدخول بنجاح. جارٍ فتح مزرعتك...');window.location.assign('./dashboard.html');};
function setMode(isSignup){
 if(busy)return;signupMode=isSignup;
 $('loginMode').setAttribute('aria-pressed',String(!isSignup));$('signupMode').setAttribute('aria-pressed',String(isSignup));
 $('nameWrap').hidden=!isSignup;fullName.disabled=!isSignup;fullName.required=isSignup;
 $('confirmWrap').hidden=!isSignup;confirmPassword.disabled=!isSignup;confirmPassword.required=isSignup;
 password.autocomplete=isSignup?'new-password':'current-password';
 $('pageTitle').textContent=isSignup?'إنشاء حساب جديد 🌱':'أهلاً بك في أور 🌾';
 $('pageIntro').textContent=isSignup?'خلّينا ننشئ حسابك خطوة بخطوة. أدخل اسمك وبريدك الإلكتروني واختر كلمة مرور.':'سجّل دخولك حتى تتابع مزرعتك وحقولك من مكان واحد. العملية سهلة وتستغرق دقيقة.';
 $('passwordHint').textContent=isSignup?'اختر عبارة مرور من 12 حرفاً أو أكثر، سهلة عليك وصعبة التخمين. مثال: قمحنا_في_الموسم_2027':'اكتب كلمة المرور التي اخترتها عند إنشاء حسابك.';
 $('submitAuth').textContent=isSignup?'إنشاء حسابي':'دخول إلى حسابي';password.value='';confirmPassword.value='';
 say(isSignup?'أدخل بياناتك لإنشاء حساب جديد.':'أدخل بريدك الإلكتروني وكلمة المرور للدخول.');
}
async function authenticate(){
 if(busy||!form.reportValidity())return;
 const cleanEmail=email.value.trim();
 if(signupMode){
  if(fullName.value.trim().length<2){say('اكتب اسمك حتى نكمل إنشاء الحساب.');fullName.focus();return;}
  if([...password.value].length<12){say('كلمة المرور للحساب الجديد يجب أن تكون 12 حرفاً على الأقل.');password.focus();return;}
  if(password.value!==confirmPassword.value){say('كلمتا المرور غير متطابقتين. أعد كتابتهما.');confirmPassword.focus();return;}
 }
 setBusy(true);say(signupMode?'جارٍ إنشاء حسابك، انتظر قليلاً...':'جارٍ تسجيل الدخول...');
 try{
  const credentials={email:cleanEmail,password:password.value};
  const {data,error}=signupMode?await withDeadline(supabase.auth.signUp({...credentials,options:{data:{full_name:fullName.value.trim()}}})):await withDeadline(supabase.auth.signInWithPassword(credentials));
  if(error){say(signupMode?'لم نتمكن من إنشاء الحساب. تأكد من البريد الإلكتروني وحاول مرة ثانية. إذا كان البريد مستخدماً، جرّب تسجيل الدخول.':'لم يتم الدخول. تأكد من البريد وكلمة المرور، وإذا نسيت تأكد من لغة لوحة المفاتيح.');return;}
  if(data?.session)openDashboard();
  else if(signupMode)say('تم استلام طلب إنشاء الحساب. افتح بريدك الإلكتروني واضغط رابط التأكيد، وبعدها ارجع إلى أور وسجّل الدخول.');
  else say('لم يكتمل تسجيل الدخول. قد تحتاج إلى تأكيد بريدك الإلكتروني أولاً.');
 }catch{say('الاتصال بالإنترنت غير مستقر أو الخدمة مشغولة. تأكد من الإنترنت ثم حاول مرة ثانية.');}
 finally{password.value='';confirmPassword.value='';setBusy(false);}
}
form.addEventListener('submit',event=>{event.preventDefault();return authenticate();});
$('loginMode').addEventListener('click',()=>setMode(false));$('signupMode').addEventListener('click',()=>setMode(true));
$('togglePassword').addEventListener('click',()=>{const visible=password.type==='password';password.type=visible?'text':'password';confirmPassword.type=visible?'text':'password';$('togglePassword').textContent=visible?'إخفاء':'إظهار';$('togglePassword').setAttribute('aria-pressed',String(visible));});
$('logout').addEventListener('click',async()=>{if(busy)return;setBusy(true);say('جارٍ تسجيل الخروج من هذا الجهاز...');try{const {error}=await withDeadline(supabase.auth.signOut());say(error?'تعذر تسجيل الخروج. حاول مرة ثانية.':'تم تسجيل الخروج.');}catch{say('تعذر الاتصال بالخدمة. حاول مرة ثانية.');}finally{password.value='';confirmPassword.value='';setBusy(false);}});
withDeadline(supabase.auth.getSession()).then(({data,error})=>{if(busy)return;if(error)say('تعذر التحقق من الحساب. أعد تحميل الصفحة وحاول مرة ثانية.');else if(data?.session)openDashboard();else say('اختر «عندي حساب» للدخول أو «حساب جديد» للتسجيل لأول مرة.');}).catch(()=>{if(!busy)say('تعذر التحقق من الحساب بسبب الاتصال. حاول مرة ثانية.');});
