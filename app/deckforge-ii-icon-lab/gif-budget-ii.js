'use strict';
// D200X vendor forum reply 2026-12-07: standard 300KB, wide 600KB.
// Conservative decimal-byte caps on original GIF file size, not base64 or ZIP.
(function(root){
 const STANDARD_GIF_LIMIT=300000,WIDE_GIF_LIMIT=600000;
 const gifLimitForSlot=(index)=>index===13?WIDE_GIF_LIMIT:STANDARD_GIF_LIMIT;
 const api=Object.freeze({STANDARD_GIF_LIMIT,WIDE_GIF_LIMIT,gifLimitForSlot});
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.IIGifBudget=api;
})(typeof window==='object'?window:globalThis);
