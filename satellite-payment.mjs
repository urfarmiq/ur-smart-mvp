// Compatibility helpers retained for older pages. Digital satellite analysis is free.
export const SATELLITE_PAYMENT_MESSAGE='التحليل الفضائي متاح مجانًا بعد تسجيل الدخول واختيار حقل تملكه وحفظ حدوده.';
export function satelliteAccessUrl(){return './satellite-analysis.html';}
export function updateSatelliteAccessLink(link){if(link)link.href=satelliteAccessUrl();}
export function isSatellitePaymentRequired(){return false;}
export function satelliteResponseError(response,data,fallback='تعذر تحميل التحليل الفضائي.'){
 return Error(data?.message||data?.error||fallback);
}
export function showSatellitePayment(container){
 if(!container)return;
 const message=document.createElement('p');
 message.textContent=SATELLITE_PAYMENT_MESSAGE+' إذا تعذر التحليل فتحقق من اتصال الخادم وحدود الحقل، ثم أعد المحاولة.';
 container.replaceChildren(message);
}
