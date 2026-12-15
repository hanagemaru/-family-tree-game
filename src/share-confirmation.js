/** Same title-free native confirmation as Sweeper #64; never saves results. */
export function showShareConfirmation({imageUrl,intent,trigger}){
 if(document.querySelector('.share-confirm-dialog[open]'))return;
 const dialog=document.createElement('dialog');
 dialog.className='share-confirm-dialog';
 dialog.setAttribute('aria-label','投稿画像プレビュー');
 dialog.innerHTML='<div class="share-confirm-content"><figure class="share-card-preview"><figcaption>投稿画像プレビュー</figcaption><div class="share-card-image"><span class="share-card-status" role="status">画像を読み込み中…</span></div></figure><p class="share-card-note">Xの投稿前画面では画像が表示されない場合があります。</p><button type="button" class="sheet-btn primary share-confirm-post">Xでポスト</button><button type="button" class="sheet-btn secondary share-confirm-back">戻る</button></div>';
 const box=dialog.querySelector('.share-card-image'),status=box.querySelector('.share-card-status'),back=dialog.querySelector('.share-confirm-back');
 const image=document.createElement('img');image.width=1200;image.height=630;image.alt='投稿される結果画像';
 image.onload=()=>{status.hidden=true;};
 image.onerror=()=>{image.remove();status.hidden=false;status.textContent='画像を確認できませんでした。投稿は可能です。';};
 box.prepend(image);
 const close=()=>{
  if(dialog.open)dialog.close();
  dialog.remove();
  if(trigger?.isConnected&&!trigger.disabled)trigger.focus({preventScroll:true});
 };
 back.onclick=close;
 dialog.querySelector('.share-confirm-post').onclick=()=>{window.open(intent,'_blank','noopener,noreferrer');close();};
 dialog.oncancel=e=>{e.preventDefault();close();};
 dialog.onclick=e=>{if(e.target!==dialog)return;const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();};
 dialog.onkeydown=e=>e.stopPropagation();
 document.body.append(dialog);dialog.showModal();back.focus({preventScroll:true});image.src=imageUrl;
}
