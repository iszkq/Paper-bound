async page => {
  const context=await page.context().browser().newContext({viewport:{width:1440,height:1000},acceptDownloads:true});
  const test=await context.newPage(),errors=[];
  const check=(value,message)=>{if(!value)throw Error(message);};
  test.on('pageerror',error=>errors.push(error.message));
  const ready=async()=>{await test.waitForFunction(()=>window.noteCloud);await test.evaluate(()=>noteCloud.ready);};
  try {
    await test.goto('http://127.0.0.1:4173/index.html');await ready();
    const toggle=test.locator('#notebookToggle'),font=test.locator('#fontFamilyPicker'),sheet=test.locator('#notebookEditor');
    const selected=()=>toggle.getAttribute('aria-pressed');
    const rulesToggle=test.locator('#notebookRulesToggle');
    const blank=locator=>locator.evaluate(e=>getComputedStyle(e).backgroundImage==='none');
    const state=()=>test.evaluate(()=>JSON.stringify(noteApp.getState().data));
    check(await selected()==='false'&&await test.locator('.edit-pair').first().isVisible(),'Original editor must be the initial layout');
    check(await font.inputValue()==='HanChanFangKai','Default font is not shown in the picker');
    check(!await rulesToggle.isVisible(),'The rules toggle should not appear in the split editor');
    await test.evaluate(()=>{
      const library=noteRuntime.clone(noteApp.getState().library);
      const doc=library.documents.find(doc=>doc.id===library.activeId);
      doc.data={...doc.data,title:'横线笔记本验证',blocks:[{title:'读前摘记',html:'<p>前面的文字</p>',position:'top'},{title:'收笔',html:'<p>末尾的文字</p>',position:'bottom'}],
        paragraphs:[{html:'<h1>第一则正文</h1>',noteHtml:'<p>第一则<span style="font-size:36px">想法</span></p>'},{html:'<p><strong>第二则正文</strong></p>',noteHtml:''}]};
      noteApp.replaceLibrary(library);
    });
    const checkRules=async locator=>{
      await test.evaluate(()=>document.fonts.ready);
      await test.evaluate(()=>noteApp.refreshNotebookRules());
      const measured=await locator.evaluate(sheet=>{
        const y=sheet.getBoundingClientRect().top,css=getComputedStyle(sheet);
        const rules=Array.from(decodeURIComponent(css.backgroundImage).matchAll(/M0 (\d+)h1/g),match=>+match[1]);
        const walk=document.createTreeWalker(sheet,NodeFilter.SHOW_TEXT),range=document.createRange(),rects=[];
        while(walk.nextNode()){
          range.selectNodeContents(walk.currentNode);
          rects.push(...[...range.getClientRects()].filter(rect=>rect.width>0&&rect.height>0));
        }
        return {rules,overlap:rules.some(rule=>rects.some(rect=>y+rule+1>rect.top&&y+rule<rect.bottom))};
      });
      check(measured.rules.length>=5&&!measured.overlap,'A notebook rule intersects laid out text: '+JSON.stringify(measured));
      return measured.rules;
    };
    const original=await state();
    await toggle.click();
    check(await selected()==='true'&&await sheet.isVisible(),'Notebook editor is missing');
    check(await test.locator('.workspace [contenteditable]:visible').count()===1,'Notebook must be a single editing host');
    for(const id of ['structuredEditor','addBtn','addBottom','topBlockEditors','bottomBlockEditors']){
      check(!await test.locator('#'+id).isVisible(),'Notebook still shows controls from the split editor: '+id);
    }
    check((await sheet.innerText()).replace(/\s/g,'')==='读前摘记前面的文字第一则正文第一则想法第二则正文收笔末尾的文字','Existing content not merged in reading order');
    check(await state()===original,'Changing layout changed the underlying document');
    check(await sheet.evaluate(e=>getComputedStyle(e).fontFamily.includes('HanChanFangKai')),'Notebook default font changed');
    check(!await test.locator('.meta-row').isVisible(),'Notebook still shows metadata fields');
    const originalRules=await checkRules(sheet);
    check(await rulesToggle.isVisible()&&await rulesToggle.getAttribute('aria-pressed')==='true','Notebook rules should be on by default');
    await rulesToggle.click();
    check(await rulesToggle.getAttribute('aria-pressed')==='false'&&await blank(sheet),'The button did not hide the notebook rules');
    check(await state()===original,'Toggling the rules changed the document');
    check(await test.locator('.editor-head').evaluate(e=>getComputedStyle(e).borderBottomColor==='rgba(0, 0, 0, 0)'),'Title divider remained on blank paper');
    await test.locator('[data-view=preview]').click();
    check(await blank(test.locator('.notebook-paper-copy')),'Preview should inherit the blank paper setting');
    await test.reload();await ready();
    check(await rulesToggle.getAttribute('aria-pressed')==='false'&&await blank(sheet),'Blank paper preference was not restored');
    await rulesToggle.click();
    check(await rulesToggle.getAttribute('aria-pressed')==='true','Notebook rules did not switch back on');
    await checkRules(sheet);
    await test.evaluate(()=>{
      const heading=document.querySelector('#notebookEditor h1'),range=document.createRange(),selection=getSelection();
      document.querySelector('#notebookEditor').focus();range.selectNodeContents(heading);selection.removeAllRanges();selection.addRange(range);
    });
    await test.locator('#fontSizePicker').selectOption('48');
    check(JSON.stringify(await checkRules(sheet))!==JSON.stringify(originalRules),'Changing font size did not reposition the rules');
    check(await toggle.evaluate(e=>getComputedStyle(e).color==='rgb(183, 53, 48)'),'Notebook toggle should use the paper theme red');
    await test.evaluate(()=>{
      const p=document.querySelector('#notebookEditor [data-notebook-part="n0"] p'),range=document.createRange(),selection=getSelection();
      document.querySelector('#notebookEditor').focus();range.selectNodeContents(p);range.collapse(false);selection.removeAllRanges();selection.addRange(range);
    });
    await test.keyboard.insertText('补充笔记');
    await test.keyboard.press('Enter');await test.keyboard.insertText('换行继续写');
    const updated=JSON.parse(await state());
    check(updated.paragraphs[0].noteHtml.includes('补充笔记')&&updated.paragraphs[0].noteHtml.includes('换行继续写'),'Notebook edits were not saved to the original text');
    check(updated.paragraphs[1].html==='<p><strong>第二则正文</strong></p>','An unrelated field lost its rich formatting');
    await test.locator('[data-view=preview]').click();
    check(await test.locator('#paper .notebook-paper-copy').count()===1&&await test.locator('#paper .content-pair,#paper .paper-custom-block').count()===0,'Preview retained split sections');
    check((await test.locator('#paper .notebook-paper-copy').innerText()).includes('换行继续写'),'Preview lost current edits');
    check(await test.locator('#paper .paper-byline,#paper .paper-date,#paper .paper-brand,#paper .paper-table-meta').count()===0,'Notebook preview still shows metadata');
    const previewSheet=test.locator('#paper .notebook-paper-copy');
    await checkRules(previewSheet);
    await test.locator('#previewReadingSize').selectOption('24');
    await checkRules(previewSheet);
    const exportSize=await test.evaluate(async()=>{
      const exportData=await noteApp.prepareImageExport(),canvas=await exportData.renderPage(0);
      const paper=document.querySelector('#paper'),sheet=paper.querySelector('.notebook-paper-copy'),box=sheet.getBoundingClientRect();
      const rules=[...decodeURIComponent(getComputedStyle(sheet).backgroundImage).matchAll(/M0 (\d+)h1/g)].map(match=>+match[1]);
      const y=(box.top-paper.getBoundingClientRect().top+rules.at(-1))*2;
      const pixel=canvas.getContext('2d').getImageData(Math.floor((box.right-paper.getBoundingClientRect().left-12)*2),Math.floor(y)-2,1,7).data;
      let hasLine=false;
      for(let i=0;i<pixel.length;i+=4)if(pixel[i]===233&&pixel[i+1]===221&&pixel[i+2]===215)hasLine=true;
      return {pages:exportData.pages.length,columns:exportData.columnsHeight,width:canvas.width,height:canvas.height,hasLine};

    });
    check(exportSize.pages===1&&exportSize.columns===0&&exportSize.width>0&&exportSize.height>0&&exportSize.hasLine,'Notebook PNG export did not show ruled paper: '+JSON.stringify(exportSize));
    await test.reload();await ready();
    check(await selected()==='true'&&(await sheet.innerText()).includes('换行继续写'),'Notebook mode or text did not survive reload');
    await toggle.click();
    check(await selected()==='false'&&(await test.locator('.annotation-text').first().innerText()).includes('换行继续写'),'Notebook edits were not restored to the original editor');
    check(await test.locator('.meta-row').isVisible()&&await test.locator('#authorInput').inputValue()==='林知夏','Returning to columns did not restore the original metadata');
    check(await test.locator('.paragraph-text').last().locator('strong').count()===1,'Original rich text missing on return');
    await test.locator('[data-view=preview]').click();await test.locator('[data-layout=table]').click();
    await toggle.click();await toggle.click();
    check(await test.locator('#paper.table-layout').count()===1,'Previous preview layout was lost');
    await test.locator('[data-view=edit]').click();await font.selectOption('KaiTiGB2312');
    await test.evaluate(()=>noteApp.save());await test.reload();await ready();
    check(await font.inputValue()==='KaiTiGB2312','An explicit document font was replaced');
    await test.setViewportSize({width:320,height:667});await toggle.click();
    check(await sheet.isVisible()&&await test.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Mobile notebook overflows horizontally');
    await checkRules(sheet);
    await sheet.fill('整页替换后只有这一行');await test.evaluate(()=>noteApp.save());await test.reload();await ready();
    check((await sheet.innerText()).trim()==='整页替换后只有这一行','Replacing the whole sheet lost text or restored deleted sections');
    check(!errors.length,'Browser errors: '+errors.join('; '));
    return {passed:true,exportSize,errors};
  }finally{await context.close();}
}
