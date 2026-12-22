/* HAVE FUN !! osu! 活動 Season 1：回饋表單的 Google 表單版（owner 2026-12-22）。
   題目和網站活動頁的「📝 回饋」相同（netlify/functions/event-feedback.js）。

   用法：
   1. 打開 https://script.google.com ，按「新專案」。
   2. 把這整個檔案貼進去（取代原本的內容），按上方的「執行」（函式選 makeFeedbackForm）。
   3. 第一次會要你允許「建立 Google 表單」的權限，照畫面按允許。
   4. 執行完，下方「執行記錄」會印出表單的編輯網址和填寫網址；表單也會出現在你的 Google 雲端硬碟。
   「其他」選項會讓填的人自己打字（Google 表單內建）。 */
function makeFeedbackForm() {
  const form = FormApp.create('HAVE FUN !! osu! 活動 Season 1 · 回饋表單');
  form.setDescription('謝謝你參加第一期！不好意思占用你一點時間，請告訴我們哪裡做得不錯、好玩，或是哪裡要改的。我們會在第二期照大家的意見去做調整。標 * 的是必填的。')
      .setCollectEmail(false)
      .setAllowResponseEdits(true)
      .setProgressBar(true);

  const scale = (title, low, high, required) => form.addScaleItem().setTitle(title).setBounds(1, 5).setLabels(low, high).setRequired(!!required);
  const one = (title, choices, other, required) => { const q = form.addMultipleChoiceItem().setTitle(title).setChoiceValues(choices).setRequired(!!required); if (other) q.showOtherOption(true); return q; };
  const many = (title, choices, other, required) => { const q = form.addCheckboxItem().setTitle(title).setChoiceValues(choices).setRequired(!!required); if (other) q.showOtherOption(true); return q; };

  form.addTextItem().setTitle('你的 osu! 名稱').setHelpText('想匿名可以不填').setRequired(false);

  form.addPageBreakItem().setTitle('1. 你的參加情況');
  many('參加了哪些模式', ['osu!', 'Taiko', 'Catch', 'Mania 4K'], false, true);
  one('大約打了幾輪', ['一輪都沒打', '1～2 輪', '3～4 輪', '5～6 輪', '7 輪全部'], false, true);
  many('沒有每輪都打的原因', ['沒時間', '忘記了', '圖太難', '圖太簡單', '不喜歡那輪的圖', '交成績太麻煩', '覺得追不上了'], true, false);
  one('怎麼知道這個活動的', ['Discord 公告', '網站', '朋友', 'osu! 私訊'], true, false);
  one('大多用什麼交成績', ['網站上傳重播', 'Discord /submit', '桌面 App', '都有'], false, false);

  form.addPageBreakItem().setTitle('2. 給個分數');
  scale('整體來說，這次活動好玩嗎', '不好玩', '非常好玩', true);
  scale('圖池的難度（對你的分組來說）', '太簡單', '太難', false).setHelpText('3 是剛好');
  scale('選出來的圖好不好玩', '無聊', '很好玩');
  scale('交成績方不方便', '很麻煩', '很方便');
  scale('活動分數的算法看得懂嗎', '看不懂', '很清楚');
  scale('分組（1～4 位數／5～7 位數）公平嗎', '不公平', '很公平');
  scale('活動頁面好不好用', '難用', '好用');
  one('每輪 3 天', ['太短', '剛好', '太長'], false, false);
  one('別人的分數到下一輪才公開', ['喜歡', '沒差', '想即時看'], false, false);

  form.addPageBreakItem().setTitle('3. 下一期');
  one('會參加第二期嗎', ['一定會', '看時間', '不會'], false, true);
  many('第二期想要什麼', ['Mania 7K', '更多輪', '更少輪', '每輪更多圖', '雙人／隊伍賽', '直接 1v1 對戰', '主題圖池', '不同的獎品'], true, false);
  form.addTextItem().setTitle('這期最喜歡的一張圖').setHelpText('歌名或圖的連結');
  form.addParagraphTextItem().setTitle('遇到的問題或 bug');
  form.addParagraphTextItem().setTitle('還想說的話');

  Logger.log('編輯：' + form.getEditUrl());
  Logger.log('填寫：' + form.getPublishedUrl());
}
