(() => {
  'use strict';
  const $=(s,root=document)=>root.querySelector(s), app=window.noteApp;
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=paths=>'<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">'+paths+'</svg>';
  const folderIcon=icon('<path d="M3 6h7l2 2h9v11H3z"/>'),bookIcon=icon('<path d="M4 3h16v18H4zM8 3v18M12 9h5M14.5 6.5v7"/>');
  let folder='all';
  const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}};
  const download=(blob,name)=>{const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);};
  const newDialog=(title,html)=>{let d=$('#actionDialog');if(d)d.remove();d=document.createElement('dialog');d.id='actionDialog';d.className='app-dialog';d.innerHTML='<form method="dialog" class="dialog-close-row"><button class="small-icon-btn" aria-label="关闭">×</button></form><h2>'+esc(title)+'</h2>'+html;document.body.append(d);closeOnBackdrop(d);d.showModal();return d;};
  function closeOnBackdrop(dialog){
    let pressedOutside=false;
    const outside=e=>{const r=dialog.getBoundingClientRect();return e.target===dialog&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom);};
    dialog.addEventListener('pointerdown',e=>{pressedOutside=outside(e);});
    dialog.addEventListener('click',e=>{if(pressedOutside&&outside(e))dialog.close();pressedOutside=false;});
    dialog.addEventListener('pointercancel',()=>{pressedOutside=false;});
    dialog.addEventListener('close',()=>{pressedOutside=false;});
  }
  closeOnBackdrop($('#libraryDialog'));
  let wordParserLoading=null;
  function loadWordParser(){
    if(window.mammoth)return Promise.resolve(window.mammoth);
    if(!wordParserLoading)wordParserLoading=new Promise((resolve,reject)=>{
      const script=document.createElement('script'),workspaceURL=new URL(document.querySelector('script[src*="workspace.js"]').src);
      script.src=new URL('vendor/mammoth.browser.min.js'+workspaceURL.search,workspaceURL).href;
      script.onload=()=>{if(window.mammoth)resolve(window.mammoth);else{wordParserLoading=null;script.remove();reject(Error('Word 解析器加载失败，请刷新重试。'));}};
      script.onerror=()=>{wordParserLoading=null;script.remove();reject(Error('Word 解析器加载失败，请检查网络后重试。'));};document.head.append(script);
    });
    return wordParserLoading;
  }
  $('#importBtn').title='从文件或粘贴文本导入';
  $('#importBtn').onclick=()=>{
    const templates=app.getState().library.templates;
    const templateOptions=templates.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.name)+(t.id===app.getState().library.defaultTemplateId?'（默认）':'')+'</option>').join('');
    const dialog=newDialog('导入文章','<p class="dialog-copy">支持 Word（.docx）、TXT、Markdown、HTML，也可粘贴正文。</p><label>导入到<select id="articleImportTarget"><option value="new">新建文档</option><option value="current">替换当前文档的正文和栏目</option></select></label><label>使用模板<select id="articleImportTemplate"><option value="">不使用模板</option>'+templateOptions+'</select></label><p class="dialog-copy" id="articleImportTemplateHint">不使用模板时沿用原有导入方式；选择模板后保留模板标题和刊头，正文以导入内容替换模板正文与栏目。</p><button class="btn" id="articleChooseFile">选择文件</button><form id="articlePasteForm"><label>文章标题（选填）<input id="articlePasteTitle" maxlength="160" placeholder="未填写时使用默认标题"></label><label>粘贴正文<textarea id="articlePasteText" rows="9" placeholder="在这里粘贴文章，段落之间空一行。" required></textarea></label><p class="dialog-copy" id="articlePasteStatus" role="status" hidden></p><div class="dialog-actions"><button class="btn btn-primary" type="submit">导入文本</button><button class="btn" type="button" id="articleImportCancel">取消</button></div></form>');
    dialog.classList.add('article-import-dialog');
    const input=$('#articlePasteText'),status=$('#articlePasteStatus');
    const templatePicker=$('#articleImportTemplate'),titleInput=$('#articlePasteTitle');
    templatePicker.onchange=()=>{titleInput.placeholder=templatePicker.value?'留空时保留模板标题':'未填写时使用默认标题';$('#articleImportTemplateHint').textContent=templatePicker.value?'将沿用模板标题和刊头；导入内容会替换模板正文与栏目。':'不使用模板时沿用原有导入方式；选择模板后保留模板标题和刊头，正文以导入内容替换模板正文与栏目。';};
    input.oninput=()=>{const count=app.parseArticle(input.value).length;status.hidden=!count;status.textContent=count?'将导入 '+count+' 个文段':'';};
    $('#articleImportCancel').onclick=()=>dialog.close();
    $('#articlePasteForm').onsubmit=e=>{
      e.preventDefault();if(!input.value.trim()){status.textContent='请先粘贴正文';input.focus();return;}
      const createNew=$('#articleImportTarget').value==='new',templateId=templatePicker.value,title=titleInput.value.trim()||(createNew&&!templateId?'导入的文章':'');
      if(app.importArticle(app.parseArticle(input.value),title,$('#articleImportTarget').value==='new',templateId))dialog.close();
    };
    $('#articleChooseFile').onclick=()=>$('#importFile').click();
    $('#importFile').onchange=async e=>{
      const file=e.target.files?.[0];if(!file)return;
      const createNew=$('#articleImportTarget').value==='new',templateId=templatePicker.value,choose=$('#articleChooseFile'),submit=$('#articlePasteForm button[type="submit"]'),targetId=app.getState().activeDoc.id;
      choose.disabled=submit.disabled=true;status.hidden=false;status.textContent='正在读取文件…';
      try{
        const ext=file.name.split('.').pop().toLowerCase();let paragraphs;
        if(ext==='doc')throw Error('旧版 .doc 暂不支持，请在 Word 中另存为 .docx 后导入。');
        if(!['docx','txt','md','markdown','html','htm'].includes(ext))throw Error('请选择 Word（.docx）、TXT、Markdown 或 HTML 文件。');
        if(file.size>20*1024*1024)throw Error('文件超过 20 MB，请拆分后再导入。');
        if(ext==='docx'){
          status.textContent='正在解析 Word 正文…';const parser=await loadWordParser();
          let result;
          try{result=await parser.convertToHtml({arrayBuffer:await file.arrayBuffer()},{styleMap:['u => u','strike => s',"highlight[color='yellow'] => span[style='background-color:#ffff00']"],convertImage:parser.images.imgElement(()=>Promise.resolve({src:''})),externalFileAccess:false});}
          catch{throw Error('无法读取此 Word 文件，请确认它是未加密且完整的 .docx 文件。');}
          paragraphs=app.parseArticle(result.value,'docx');
        }else paragraphs=app.parseArticle(await file.text(),ext);
        if(!dialog.open)return;
        if(!createNew&&app.getState().activeDoc.id!==targetId)throw Error('当前文档已切换，请重新选择导入目标。');
        if(!paragraphs.length)throw Error('文件中没有可导入的文字正文。');
        const title=titleInput.value.trim()||(!templateId?file.name.replace(/\.[^.]+$/,''):'');
        if(app.importArticle(paragraphs,title,createNew,templateId))dialog.close();
        else status.textContent='已取消导入，原文档保持不变。';
      }catch(err){status.textContent=err.message||'文件读取失败，请重试。';}
      finally{e.target.value='';choose.disabled=submit.disabled=false;}
    };
  };
  const templateOptions=(templates,selected='')=>templates.map(t=>'<option value="'+esc(t.id)+'" '+(t.id===selected?'selected':'')+'>'+esc(t.name)+(t.id===app.getState().library.defaultTemplateId?'（默认）':'')+'</option>').join('');
  const templateSummary=template=>{
    if(!template)return '保留默认顶部信息，正文和分析从空白开始。';
    const d=template.data;
    return '文档标题：'+(d.title||'未命名笔记')+'；作者：'+(d.author||'未填写')+'；'+d.blocks.length+' 个栏目，'+d.paragraphs.length+' 组文段与分析。';
  };
  const templateSearchText=template=>{
    const d=template.data,rich=[...d.blocks.map(block=>block.html),...d.paragraphs.flatMap(p=>[p.html,p.noteHtml])].map(html=>new DOMParser().parseFromString(html,'text/html').body.textContent).join(' ');
    return [template.name,d.title,d.author,d.source,d.topic,...d.blocks.map(block=>block.title),rich].join(' ').toLocaleLowerCase();
  };
  app.requestNewDocument=(folderId='')=>{
    const {library}=app.getState();
    if(!library.templates.length){$('[data-view="edit"]').click();app.newDocument(folderId,'');return;}
    const selected=library.defaultTemplateId||'',initial=library.templates.find(t=>t.id===selected),searchIndex=library.templates.map(template=>({template,text:templateSearchText(template)}));
    const d=newDialog('新建文档','<form id="newFromTemplateForm"><label>搜索模板<input id="newTemplateSearch" type="search" autocomplete="off" placeholder="按名称、标题或正文搜索"></label><label>选择模板<select id="newTemplatePicker"><option value="">空白文档</option>'+templateOptions(library.templates,selected)+'</select></label><p class="dialog-copy" id="newTemplateSummary">'+esc(templateSummary(initial))+'</p><label>文档标题<input id="newTemplateTitle" maxlength="160" value="'+esc(initial?.data.title||'')+'" placeholder="未命名笔记"></label><div class="dialog-actions"><button type="submit" class="btn btn-primary">创建文档</button><button type="button" class="btn" id="newBlankDocument">直接新建空白</button></div></form>');
    const updateSelection=()=>{const template=app.getState().library.templates.find(t=>t.id===$('#newTemplatePicker').value);$('#newTemplateSummary').textContent=templateSummary(template);$('#newTemplateTitle').value=template?.data.title||'';};
    $('#newTemplatePicker').onchange=updateSelection;
    $('#newTemplateSearch').oninput=()=>{const query=$('#newTemplateSearch').value.trim().toLocaleLowerCase(),picker=$('#newTemplatePicker'),previous=picker.value,matches=searchIndex.filter(entry=>entry.text.includes(query)).map(entry=>entry.template);picker.replaceChildren(new Option('空白文档',''),...matches.map(t=>new Option(t.name+(t.id===library.defaultTemplateId?'（默认）':''),t.id)));picker.value=matches.some(t=>t.id===previous)?previous:matches.some(t=>t.id===library.defaultTemplateId)?library.defaultTemplateId:matches[0]?.id||'';updateSelection();};
    $('#newFromTemplateForm').onsubmit=e=>{e.preventDefault();const templateId=$('#newTemplatePicker').value,title=$('#newTemplateTitle').value;d.close();$('[data-view="edit"]').click();app.newDocument(folderId,templateId,title);};
    $('#newBlankDocument').onclick=()=>{d.close();$('[data-view="edit"]').click();app.newDocument(folderId,'');};
  };
  function saveDocumentAsTemplate(sourceId=app.getState().activeDoc.id){
    app.save();const {library}=app.getState(),source=library.documents.find(doc=>doc.id===sourceId);if(!source)return;
    const d=newDialog('将文档存为模板','<form id="saveTemplateForm"><p class="dialog-copy">保存「'+esc(source.title)+'」的标题、顶部信息、栏目、正文、分析和文字格式。以后新建时可以直接复用。</p><label>模板名称<input id="templateName" maxlength="80" required value="'+esc(source.title.slice(0,80))+'" autofocus></label><label class="template-default-option"><input type="checkbox" id="templateMakeDefault" '+(!library.defaultTemplateId?'checked':'')+'>设为新建文档的默认模板</label><div class="dialog-actions"><button class="btn btn-primary" type="submit">保存模板</button></div></form>');
    $('#saveTemplateForm').onsubmit=e=>{e.preventDefault();const template=app.saveTemplate($('#templateName').value,'',sourceId);if(!template)return;if($('#templateMakeDefault').checked)app.setDefaultTemplate(template.id);d.close();app.toast('模板已保存，新建文档时可以选择');};
  }
  function manageTemplates(preferred=''){
    const {library}=app.getState(),templates=library.templates,selected=templates.some(t=>t.id===preferred)?preferred:library.defaultTemplateId||templates[0]?.id||'',searchIndex=templates.map(template=>({template,text:templateSearchText(template)}));
    const d=newDialog('文档模板','<p class="dialog-copy">将常用标题、顶部信息和内容存成模板。新文档是一份独立副本，修改后不会影响模板。</p><button class="btn btn-primary" id="saveCurrentTemplate">将当前文档存为模板</button>'+(templates.length?'<section class="template-manage-section"><label>搜索模板<input id="manageTemplateSearch" type="search" autocomplete="off" placeholder="按名称、标题、作者、来源或栏目搜索"></label><label>已有模板<select id="manageTemplatePicker">'+templateOptions(templates,selected)+'</select></label><p class="dialog-copy" id="manageTemplateSummary"></p><p class="dialog-copy" id="defaultTemplateStatus" role="status"></p><div class="dialog-actions"><button class="btn btn-primary" id="useTemplate">用此模板新建</button><button class="btn" id="editTemplate">编辑模板内容</button><button class="btn" id="defaultTemplate"></button><button class="btn" id="renameTemplate">重命名</button><button class="btn" id="overwriteTemplate">用当前文档更新</button><button class="btn danger-button" id="deleteTemplate">删除模板</button></div></section>':'<p class="dialog-copy template-manage-section">还没有模板。先把当前文档调整成常用样式，再保存为模板。</p>'));
    $('#saveCurrentTemplate').onclick=()=>saveDocumentAsTemplate();
    if(!templates.length)return;
    const current=()=>app.getState().library.templates.find(t=>t.id===$('#manageTemplatePicker').value);
    function describe(){const t=current(),available=!!t;$('#manageTemplateSummary').textContent=t?templateSummary(t):'没有找到匹配的模板。';const isDefault=library.defaultTemplateId===t?.id;$('#defaultTemplate').textContent=isDefault?'取消默认':'设为默认';const activeDefault=library.templates.find(t=>t.id===library.defaultTemplateId);$('#defaultTemplateStatus').textContent=activeDefault?'默认模板：'+activeDefault.name:'默认从空白文档开始，可在新建时选择模板。';for(const id of ['useTemplate','editTemplate','defaultTemplate','renameTemplate','overwriteTemplate','deleteTemplate'])$('#'+id).disabled=!available;}
    function filterTemplates(){const query=$('#manageTemplateSearch').value.trim().toLocaleLowerCase(),picker=$('#manageTemplatePicker'),previous=picker.value,matches=searchIndex.filter(entry=>entry.text.includes(query)).map(entry=>entry.template);picker.replaceChildren(...matches.map(t=>{const option=document.createElement('option');option.value=t.id;option.textContent=t.name+(t.id===library.defaultTemplateId?'（默认）':'');return option;}));if(matches.length)picker.value=matches.some(t=>t.id===previous)?previous:matches[0].id;else{const option=document.createElement('option');option.textContent='没有匹配的模板';picker.append(option);}describe();}
    $('#manageTemplatePicker').onchange=describe;$('#manageTemplateSearch').oninput=filterTemplates;describe();
    $('#useTemplate').onclick=()=>{const t=current();if(!t)return;const folderId=app.getState().activeDoc.folderId;d.close();$('[data-view="edit"]').click();app.newDocument(folderId,t.id);};
    $('#editTemplate').onclick=()=>{const t=current();if(!t)return;const folderId=app.getState().activeDoc.folderId;d.close();$('[data-view="edit"]').click();app.newDocument(folderId,t.id);app.toast('已打开模板副本；编辑完成后回到「模板」并选择“用当前文档更新”保存。');};
    $('#defaultTemplate').onclick=()=>{const t=current();if(!t)return;app.setDefaultTemplate(library.defaultTemplateId===t.id?'':t.id);manageTemplates(t.id);};
    $('#renameTemplate').onclick=()=>{const t=current();if(!t)return;const form=newDialog('重命名模板','<form id="renameTemplateForm"><label>模板名称<input id="renameTemplateName" maxlength="80" required value="'+esc(t.name)+'" autofocus></label><button class="btn btn-primary" type="submit">保存名称</button></form>');$('#renameTemplateForm').onsubmit=e=>{e.preventDefault();app.renameTemplate(t.id,$('#renameTemplateName').value);form.close();manageTemplates(t.id);};};
    $('#overwriteTemplate').onclick=()=>{const t=current();if(!t||!confirm('用当前文档更新「'+t.name+'」？已创建的文档不会改变。'))return;app.saveTemplate(t.name,t.id);manageTemplates(t.id);app.toast('模板内容已更新');};
    $('#deleteTemplate').onclick=()=>{const t=current();if(!t||!confirm('删除模板「'+t.name+'」？已经创建的文档会保留。'))return;app.deleteTemplate(t.id);manageTemplates();};
  }
  $('#templateOpen').onclick=()=>manageTemplates();
  function drawLibrary(){
    const {session,library,activeDoc}=app.getState(),user=read('zhijian-users-v1',[]).find(x=>x.id===session);
    const cloud=window.cloudAccount?.user;$('#accountLabel').textContent=cloud?.displayName||cloud?.username||user?.displayName||user?.username||'登录 / 注册';$('#libraryDialog').dataset.currentFolder=folder;
    $('#logoutBtn').hidden=session==='guest';
    if(folder!=='all'&&folder!==''&&!library.folders.some(f=>f.id===folder))folder='all';
    const renderFolders=(parent='',depth=0)=>library.folders.filter(f=>f.parentId===parent).map(f=>'<button class="folder-button '+(folder===f.id?'active':'')+'" data-folder="'+f.id+'" draggable="true" tabindex="0" data-drag-type="folder" data-drag-id="'+f.id+'" title="拖动排序或移入文件夹，Alt+上下键排序" style="padding-left:'+(9+depth*13)+'px">'+folderIcon+esc(f.name)+'<span class="folder-count">'+library.documents.filter(d=>d.folderId===f.id).length+'</span></button>'+renderFolders(f.id,depth+1)).join('');
    $('#folderTree').innerHTML='<button class="folder-button '+(folder==='all'?'active':'')+'" data-folder="all">全部笔记<span class="folder-count">'+library.documents.length+'</span></button><button class="folder-button '+(folder===''?'active':'')+'" data-folder="">未分类</button>'+renderFolders();
    $('#renameFolderBtn').hidden=!folder||folder==='all';
    $('#currentFolderName').textContent=folder==='all'?'全部文档':folder===''?'未分类':library.folders.find(f=>f.id===folder)?.name||'文件夹';
    const q=$('#documentSearch').value.trim().toLowerCase();
    const children=q||folder===''?[]:library.folders.filter(f=>folder==='all'?!f.parentId:f.parentId===folder);
    $('#childFolders').innerHTML=children.map(f=>'<button class="child-folder" data-folder="'+f.id+'" draggable="true" data-drag-type="folder" data-drag-id="'+f.id+'" title="拖动排序或移入其他文件夹">'+folderIcon+'<span>'+esc(f.name)+'</span><span class="folder-count">打开 →</span></button>').join('');
    const docs=library.documents.filter(d=>(q||folder==='all'||d.folderId===folder)&&(!q||d.title.toLowerCase().includes(q)));
    $('#documentList').innerHTML=docs.length?docs.map(d=>'<div class="document-entry '+(activeDoc.id===d.id?'current':'')+'" draggable="true" tabindex="0" data-drag-type="doc" data-drag-id="'+d.id+'" title="拖动排序或移入文件夹，Alt+上下键排序"><button data-doc="'+d.id+'">'+esc(d.title||'未命名笔记')+'<small>'+esc(library.folders.find(f=>f.id===d.folderId)?.name||'未分类')+'</small></button><button class="small-icon-btn" data-doc-menu="'+d.id+'" aria-label="管理 '+esc(d.title)+'" title="管理笔记">⋯</button></div>').join(''):'<p class="empty-library">这里还没有笔记。可以在这个文件夹中新建。</p>';
  }
  document.addEventListener('libraryupdated',drawLibrary);
  function closeLibrary(){$('#libraryDialog').close();}
  function editDocument(id){app.openDocument(id);closeLibrary();$('[data-view="edit"]').click();}
  $('#libraryToggle').setAttribute('aria-haspopup','dialog');
  $('#libraryToggle').onclick=()=>{drawLibrary();$('#libraryDialog').showModal();};
  $('#libraryClose').onclick=closeLibrary;
  $('#documentSearch').oninput=drawLibrary;
  const enterFolder=e=>{const b=e.target.closest('[data-folder]');if(b){folder=b.dataset.folder;$('#documentSearch').value='';drawLibrary();}};
  $('#folderTree').onclick=enterFolder;
  $('#childFolders').onclick=enterFolder;
  $('#newDocumentBtn').onclick=()=>{closeLibrary();$('[data-view="edit"]').click();app.requestNewDocument(folder==='all'?'':folder);};
  $('#openFolderBtn').onclick=()=>{
    const {library}=app.getState();
    if(!library.folders.length){app.toast('还没有文件夹，请先新建一个');return;}
    const path=f=>{const names=[f.name],seen=new Set([f.id]);let parent=library.folders.find(x=>x.id===f.parentId);while(parent&&!seen.has(parent.id)){seen.add(parent.id);names.unshift(parent.name);parent=library.folders.find(x=>x.id===parent.parentId);}return names.join(' / ');};
    const d=newDialog('打开文件夹','<label>选择已有文件夹<select id="folderToOpen">'+library.folders.map(f=>'<option value="'+f.id+'">'+esc(path(f))+'</option>').join('')+'</select></label><div class="dialog-actions"><button class="btn btn-primary" id="confirmOpenFolder">打开文件夹</button></div>');
    if(library.folders.some(f=>f.id===folder))$('#folderToOpen').value=folder;
    $('#confirmOpenFolder').onclick=()=>{folder=$('#folderToOpen').value;$('#documentSearch').value='';drawLibrary();d.close();};
  };
  $('#newFolderBtn').onclick=()=>{
    const parent=folder==='all'?'':folder;
    const d=newDialog('新建文件夹','<form id="newFolderForm"><label>文件夹名称<input id="newFolderName" maxlength="80" required autofocus placeholder="例如：阅读笔记"></label><p class="dialog-copy">'+(parent?'将在当前文件夹内创建。':'将在文件库中创建。')+'</p><button type="submit" class="btn btn-primary">创建文件夹</button></form>');
    $('#newFolderForm').onsubmit=e=>{e.preventDefault();const name=$('#newFolderName').value.trim();if(!name)return;const lib=app.getState().library,id=noteRuntime.uuid();lib.folders.push({id,name,parentId:parent});folder=id;$('#documentSearch').value='';app.updateLibrary();d.close();};
  };
  $('#renameFolderBtn').onclick=()=>{
    const {library}=app.getState(),f=library.folders.find(x=>x.id===folder);if(!f)return;
    const d=newDialog('管理文件夹','<label>名称<input id="folderRename" value="'+esc(f.name)+'" maxlength="80"></label><div class="dialog-actions"><button id="saveFolderName" class="btn btn-primary">保存名称</button><button id="deleteFolder" class="btn danger-button">删除文件夹</button></div>');
    $('#saveFolderName').onclick=()=>{const n=$('#folderRename').value.trim();if(!n)return;f.name=n;app.updateLibrary();d.close();};
    $('#deleteFolder').onclick=()=>{if(!confirm('删除此文件夹及子文件夹？里面的笔记会保留并移到未分类。'))return;const ids=new Set([f.id]);let count;do{count=ids.size;library.folders.forEach(x=>{if(ids.has(x.parentId))ids.add(x.id);});}while(count!==ids.size);library.documents.forEach(x=>{if(ids.has(x.folderId))x.folderId='';});library.folders=library.folders.filter(x=>!ids.has(x.id));folder='';app.updateLibrary();d.close();};
  };
  $('#documentList').onclick=e=>{
    const open=e.target.closest('[data-doc]');if(open){editDocument(open.dataset.doc);return;}
    const menu=e.target.closest('[data-doc-menu]');if(!menu)return;
    const {library}=app.getState(),doc=library.documents.find(x=>x.id===menu.dataset.docMenu);
    const d=newDialog('管理笔记','<label>笔记名称<input id="docRename" value="'+esc(doc.title)+'" maxlength="160"></label><label>所在文件夹<select id="docFolder"><option value="">未分类</option>'+library.folders.map(f=>'<option value="'+f.id+'">'+esc(f.name)+'</option>').join('')+'</select></label><div class="dialog-actions"><button id="docSave" class="btn btn-primary">保存</button><button id="docDuplicate" class="btn">复制笔记</button><button id="docDelete" class="btn danger-button">删除</button></div>');$('#docFolder').value=doc.folderId;
    $('#docSave').onclick=()=>{doc.title=$('#docRename').value.trim()||'未命名笔记';doc.folderId=$('#docFolder').value;doc.data.title=doc.title;if(doc.id===app.getState().activeDoc.id){app.getState().data.title=doc.title;$('#titleInput').value=doc.title;$('#titleInput').dispatchEvent(new Event('input',{bubbles:true}));}app.updateLibrary();d.close();};
    const templateButton=document.createElement('button');templateButton.className='btn';templateButton.id='docSaveTemplate';templateButton.textContent='存为模板';d.querySelector('.dialog-actions').append(templateButton);templateButton.onclick=()=>{d.close();closeLibrary();saveDocumentAsTemplate(doc.id);};
    $('#docDuplicate').onclick=()=>{app.save();const copy=noteRuntime.clone(doc);copy.id=noteRuntime.uuid();copy.title+=' · 副本';copy.data.title=copy.title;library.documents.push(copy);app.openDocument(copy.id);d.close();};
    $('#docDelete').onclick=()=>{if(!confirm('删除这份笔记？此操作无法撤销。'))return;app.save();library.documents=library.documents.filter(x=>x.id!==doc.id);if(!library.documents.length)app.newDocument();else if(app.getState().activeDoc.id===doc.id)app.openDocument(library.documents[0].id);app.updateLibrary();d.close();};
  };
  // Rasterize the browser's own layout. Canvas text reconstruction changes CJK
  // wrapping and paints multiline inline highlights as one bounding rectangle.
  async function imageSnapshot(element){
    element.getBoundingClientRect(); // Trigger font selection before waiting for loads.
    await document.fonts.ready;
    const clone=element.cloneNode(true),families=new Set(),pseudoRules=[];
    const originals=[element,...element.querySelectorAll('*')],copies=[clone,...clone.querySelectorAll('*')];
    const copyStyle=(computed,target)=>{for(const property of computed){
      let value=computed.getPropertyValue(property);
      // Serialized dimensions round to 3 decimals. Avoid rounding down one layout
      // unit when re-parsing them, which otherwise accumulates over long documents.
      if((property==='width'||property==='height')&&value.endsWith('px'))value=(parseFloat(value)+0.001)+'px';
      target.style.setProperty(property,value);
    }};
    originals.forEach((original,index)=>{
      const copy=copies[index],computed=getComputedStyle(original);copyStyle(computed,copy);
      computed.fontFamily.split(',').forEach(family=>families.add(family.trim().replace(/^["']|["']$/g,'')));
      for(const pseudo of ['::before','::after']){
        const style=getComputedStyle(original,pseudo);
        if(style.content==='none'||style.content==='normal'||!style.content)continue;
        copy.setAttribute('data-export-node',index);
        const declarations=Array.from(style,property=>property+':'+style.getPropertyValue(property)+';').join('');
        pseudoRules.push('[data-export-node="'+index+'"]'+pseudo+'{'+declarations+'}');
      }
    });
    const rect=element.getBoundingClientRect();
    Object.assign(clone.style,{margin:'0',position:'relative',left:'0',top:'0',transform:'none',boxShadow:'none',width:rect.width+'px',maxWidth:'none'});
    // SVG images cannot fetch fonts. Embed only the document's used web fonts,
    // once per export, so custom Chinese fonts keep exactly the same metrics.
    const dataURL=blob=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('导出字体读取失败，请重试。'));reader.readAsDataURL(blob);});
    const fontRules=[];
    for(const sheet of document.styleSheets){
      let rules;try{rules=sheet.cssRules;}catch{continue;}
      for(const rule of rules){
        if(rule.type!==CSSRule.FONT_FACE_RULE||!families.has(rule.style.fontFamily.replace(/^["']|["']$/g,'')))continue;
        let src=rule.style.getPropertyValue('src');
        for(const match of [...src.matchAll(/url\(["']?([^"')]+)["']?\)/g)]){
          const response=await fetch(new URL(match[1],sheet.href||document.baseURI));
          if(!response.ok)throw Error('导出字体加载失败，请刷新后重试。');
          src=src.replace(match[0],'url("'+await dataURL(await response.blob())+'")');
        }
        fontRules.push('@font-face{'+rule.style.cssText.replace(/src\s*:[^;]+;/i,'src:'+src+';')+'}');
      }
    }
    const style=document.createElement('style');style.textContent=fontRules.join('\n')+'\n'+pseudoRules.join('\n');clone.prepend(style);
    const markup=new XMLSerializer().serializeToString(clone);
    const render=async(offset,height)=>{
      const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+rect.width+'" height="'+height+'"><foreignObject x="0" y="'+(-offset)+'" width="'+rect.width+'" height="'+rect.height+'">'+markup+'</foreignObject></svg>';
      const image=new Image();
      await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('图片生成失败，请使用新版浏览器重试。'));image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);});
      const canvas=document.createElement('canvas');canvas.width=Math.ceil(rect.width*2);canvas.height=Math.ceil(height*2);
      const context=canvas.getContext('2d');context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.scale(2,2);context.drawImage(image,0,0);
      return canvas;
    };
    return {render,height:rect.height,width:rect.width};
  }
  function imagePagePlan(element){
    const rect=element.getBoundingClientRect(),css=getComputedStyle(element),header=element.querySelector('.paper-header,.paper-table-header'),columns=element.querySelector('.paper-columns-head');
    const headerBottom=header.getBoundingClientRect().bottom-rect.top,columnRect=columns?.getBoundingClientRect();
    const columnsTop=columnRect?columnRect.top-rect.top:0,columnsHeight=columnRect?.height||0;
    const bottomPadding=Math.max(32,parseFloat(css.paddingBottom)),footer=24,a4Height=Math.ceil(rect.width*Math.SQRT2),longHeight=Math.ceil(rect.width*2.2),blocked=[];
    const walker=document.createTreeWalker(element,NodeFilter.SHOW_TEXT);
    while(walker.nextNode()){
      const node=walker.currentNode;if(!node.textContent.trim())continue;
      const range=document.createRange();range.selectNodeContents(node);
      for(const line of range.getClientRects())if(line.height&&line.width)blocked.push({start:line.top-rect.top-1,end:line.bottom-rect.top+6});
    }
    // Short headings stay together, and any possible cut must clear both columns.
    for(const heading of element.querySelectorAll('h2,h3,h4,h5,h6')){const box=heading.getBoundingClientRect();if(box.height<a4Height/3)blocked.push({start:box.top-rect.top-1,end:box.bottom-rect.top+6});}
    blocked.sort((a,b)=>a.start-b.start);const bands=[];
    for(const band of blocked){const previous=bands.at(-1);if(previous&&band.start<=previous.end)previous.end=Math.max(previous.end,band.end);else bands.push({...band});}
    const end=Math.max(headerBottom,element.lastElementChild.getBoundingClientRect().bottom-rect.top),pages=[];
    const boundaries=Array.from(element.querySelectorAll('.content-pair,.paper-custom-block,.paper-endnotes'),node=>node.getBoundingClientRect().top-rect.top);
    let offset=headerBottom;
    do {
      const repeatColumns=columnsHeight>0&&pages.length>0&&offset>=columnsTop+columnsHeight-1,headingHeight=headerBottom+(repeatColumns?columnsHeight:0);
      // Full pages use a bounded long-image size; a short final page uses A4.
      const remainingHeight=headingHeight+end-offset+bottomPadding+footer,pageHeight=remainingHeight<=a4Height?a4Height:longHeight,capacity=Math.max(64,pageHeight-headingHeight-bottomPadding-footer);
      let cut=Math.min(end,offset+capacity);
      if(cut<end){
        const preferred=boundaries.filter(y=>y>offset+capacity*.7&&y<=cut&&!bands.some(b=>b.start<y&&b.end>y));
        if(preferred.length)cut=preferred.at(-1);
        else {
          const band=bands.find(b=>b.start<cut&&b.end>cut);
          if(band)cut=band.start>offset+24?band.start:band.end;
        }
      }
      cut=Math.min(end,Math.max(cut,offset+1));
      const height=Math.ceil(Math.max(a4Height,cut<end?pageHeight:headingHeight+cut-offset+bottomPadding+footer));
      pages.push({start:offset,end:cut,repeatColumns,height,kind:height>a4Height?'long':'a4'});offset=cut;
    }while(offset<end-.01);
    const kinds=new Set(pages.map(page=>page.kind)),mode=kinds.size>1?'mixed':pages[0].kind;
    return {width:rect.width,headerBottom,columnsTop,columnsHeight,bottomPadding,footer,pages,mode};
  }
  async function prepareImageExport(){
    const element=$('#paper');element.getBoundingClientRect();await document.fonts.ready;app.refreshNotebookRules();
    const plan=imagePagePlan(element),snapshot=await imageSnapshot(element),header=await snapshot.render(0,plan.headerBottom);
    let columns=null;
    const renderPage=async index=>{
      const page=plan.pages[index];if(!page)throw Error('图片页码不存在。');
      const canvas=document.createElement('canvas');canvas.width=Math.ceil(plan.width*2);canvas.height=Math.ceil(page.height*2);
      const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(header,0,0);
      let y=plan.headerBottom;
      if(page.repeatColumns){if(!columns)columns=await snapshot.render(plan.columnsTop,plan.columnsHeight);ctx.drawImage(columns,0,Math.round(y*2));y+=plan.columnsHeight;}
      const body=await snapshot.render(page.start,page.end-page.start);ctx.drawImage(body,0,Math.round(y*2));body.width=0;body.height=0;
      ctx.scale(2,2);ctx.fillStyle='#737a7e';ctx.font='12px sans-serif';ctx.textAlign='center';ctx.fillText((index+1)+' / '+plan.pages.length,plan.width/2,page.height-plan.bottomPadding/2);
      return canvas;
    };
    return {...plan,renderPage};
  }
  app.prepareImageExport=prepareImageExport;
  // Preview sizing and image export share the same layout and document fonts.
  const toolbar=$('.preview-toolbar');
  const previewWrap=$('.preview-wrap'),readingExit=$('#exitReadingBtn');
  const readingButton=document.createElement('button');readingButton.id='readingPreviewBtn';readingButton.type='button';readingButton.className='small-icon-btn preview-reading-toggle';
  readingButton.setAttribute('aria-label','纯净全屏预览');readingButton.setAttribute('aria-pressed','false');readingButton.title='纯净全屏预览';
  readingButton.innerHTML='<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/></svg>';toolbar.append(readingButton);
  let readingScroll=0,readingStart=0,readingFullscreen=false;
  async function exitReadingPreview(){
    if(!document.body.classList.contains('clean-preview'))return;
    const scroll=readingScroll+previewWrap.scrollTop-readingStart;
    document.body.classList.remove('clean-preview');readingExit.hidden=true;readingButton.setAttribute('aria-pressed','false');readingFullscreen=false;
    if(document.fullscreenElement===previewWrap)try{await document.exitFullscreen();}catch{}
    window.scrollTo(0,scroll);readingButton.focus({preventScroll:true});
  }
  readingButton.onclick=async()=>{
    if(document.body.classList.contains('clean-preview'))return;
    const paperTop=$('#paper').getBoundingClientRect().top;readingScroll=window.scrollY;
    document.body.classList.add('clean-preview');readingExit.hidden=false;readingButton.setAttribute('aria-pressed','true');
    previewWrap.scrollTop=Math.max(0,$('#paper').getBoundingClientRect().top-paperTop);readingStart=previewWrap.scrollTop;
    readingExit.focus({preventScroll:true});
    // Keep the clean reading layout when native fullscreen is unavailable.
    if(previewWrap.requestFullscreen)try{
      await previewWrap.requestFullscreen();
      readingFullscreen=document.fullscreenElement===previewWrap;
      if(!document.body.classList.contains('clean-preview')&&document.fullscreenElement===previewWrap)await document.exitFullscreen();
    }catch{}
  };
  readingExit.onclick=exitReadingPreview;
  window.addEventListener('beforeprint',exitReadingPreview);
  document.addEventListener('fullscreenchange',()=>{
    if(document.fullscreenElement===previewWrap)readingFullscreen=true;
    else if(readingFullscreen)exitReadingPreview();
  });
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&document.body.classList.contains('clean-preview')){event.preventDefault();event.stopImmediatePropagation();exitReadingPreview();}
  },true);
  document.querySelectorAll('[data-view="edit"]').forEach(button=>button.addEventListener('click',exitReadingPreview));
  const exportButton=document.createElement('button');exportButton.id='imageExportBtn';exportButton.className='btn';exportButton.textContent='导出图片';exportButton.title='按内容自动分页：前面使用适度长图，末页能放进 A4 就用 A4，否则按内容加长；每张保留标题和顶部信息';toolbar.insertBefore(exportButton,$('#printPreviewBtn'));
  const scaleLabel=document.createElement('label');scaleLabel.className='preview-scale-label';scaleLabel.innerHTML='阅读字号 <select id="previewReadingSize" aria-label="预览阅读字号"><option value="17">17</option><option value="19">19</option><option value="22">22</option><option value="24">24</option></select>';toolbar.insertBefore(scaleLabel,exportButton);
  $('#previewReadingSize').onchange=e=>{$('#paper').style.setProperty('--preview-reading-size',e.target.value+'px');app.refreshNotebookRules();};
  exportButton.onclick=async()=>{
    const button=exportButton;button.disabled=true;button.textContent='正在生成图片…';
    try{const prepared=await prepareImageExport(),count=prepared.pages.length;
      for(let i=0;i<count;i++){button.textContent='正在导出 '+(i+1)+' / '+count+'…';const canvas=await prepared.renderPage(i);const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw new Error('图片生成失败。');download(blob,(app.getState().data.title||'阅读笔记')+(count>1?'-'+String(i+1).padStart(String(count).length,'0'):'')+'.png');canvas.width=0;canvas.height=0;}
      app.toast(count>1?'已按内容分页导出 '+count+' 张图片，每张均保留标题；如下载受阻，请允许浏览器下载多个文件。':prepared.mode==='long'?'已按内容导出一张长图。':'图片已导出');
    }catch(err){app.toast(err.message||'图片导出失败，请重试。');}finally{button.disabled=false;button.textContent='导出图片';}
  };
  // CSV is parsed as data, including quoted fields, commas and embedded newlines.
  let verses=[],books=[],index=new Map(),selected=new Set(),tab='browse',results=[],limit=100,loading=null,queryTimer;
  function parseCSV(text){const rows=[];let row=[],field='',quoted=false;text=text.replace(/^\uFEFF/,'');for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){field+='"';i++;}else quoted=!quoted;}else if(c===','&&!quoted){row.push(field);field='';}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(field);if(row.some(Boolean))rows.push(row);row=[];field='';}else field+=c;}if(field||row.length){row.push(field);rows.push(row);}return rows;}
  const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu,'');
  const ref=v=>v.book+' '+v.chapter+':'+v.verse;
  const ordered=(text,token)=>{let at=0;for(const c of token){at=text.indexOf(c,at);if(at<0)return false;at++;}return true;};
  function selectionStatus(){ $('#bibleSelectedCount').textContent='已选 '+selected.size+' 节';$('#bibleCopy').disabled=!selected.size;$('#bibleClearSelection').disabled=!selected.size; }
  function highlight(text){const tokens=$('#bibleQuery').value.trim().split(/\s+/).filter(Boolean);if(tab!=='search'||!tokens.length)return esc(text);const escaped=tokens.map(x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).sort((a,b)=>b.length-a.length);const re=new RegExp('('+escaped.join('|')+')','gi');return text.split(re).map((x,i)=>i%2?'<mark>'+esc(x)+'</mark>':esc(x)).join('');}
  function drawVerses(){const list=results.slice(0,limit);$('#bibleResults').innerHTML=list.length?list.map(v=>'<article class="verse-row" id="verse-'+v.id+'"><input type="checkbox" id="check-'+v.id+'" data-verse="'+v.id+'" '+(selected.has(v.id)?'checked':'')+' aria-label="选择 '+ref(v)+'"><label for="check-'+v.id+'" class="verse-copy"><span class="verse-ref">'+esc(ref(v))+'</span>'+highlight(v.text)+'</label>'+(tab==='search'?'<button class="verse-jump" data-jump="'+v.id+'">跳到原文</button>':'')+'</article>').join('')+(results.length>limit?'<button id="bibleMore" class="btn bible-more">再显示 100 节（共 '+results.length+' 节）</button>':''):'<p class="bible-empty">'+(tab==='search'?'没有匹配经文。可缩短关键词，或用空格分开多个关键词。':'这个章节暂时没有经文。')+'</p>';selectionStatus();}
  const picker=$('#biblePicker'), pickerToggle=$('#biblePickerToggle');
  const oldBooks=$('#bibleOldBooks'), newBooks=$('#bibleNewBooks'), chapterList=$('#bibleChapters'), chapterGrid=$('.bible-chapter-grid',chapterList);
  let currentBook='',currentChapter=0,pickerBook='';
  function closePicker(restoreFocus=false){
    if(picker.hidden)return;
    picker.hidden=true;pickerToggle.setAttribute('aria-expanded','false');
    if(restoreFocus)pickerToggle.focus({preventScroll:true});
  }
  function setTab(next){
    tab=next;document.querySelectorAll('[data-bible-tab]').forEach(b=>b.classList.toggle('active',b.dataset.bibleTab===tab));
    $('#bibleBrowseControls').hidden=tab!=='browse';$('#bibleSearchControls').hidden=tab!=='search';
    if(tab!=='browse')closePicker();
  }
  function fillBookColumns(){
    for(const [testament,list] of [['旧约',oldBooks],['新约',newBooks]]){
      list.innerHTML=books.filter(book=>book.testament===testament).map(book=>'<button class="bible-picker-option" type="button" data-bible-book="'+esc(book.name)+'" aria-pressed="false">'+esc(book.name)+'</button>').join('');
    }
  }
  function choosePickerBook(name){
    const book=index.get(name);if(!book)return;
    pickerBook=name;
    picker.querySelectorAll('[data-bible-book]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.bibleBook===name)));
    $('#bibleChapterTitle').textContent=name+' · 章节';
    chapterGrid.innerHTML=[...book.chapters.keys()].map(chapter=>'<button class="bible-picker-option" type="button" data-bible-chapter="'+chapter+'" aria-label="第 '+chapter+' 章" aria-pressed="'+(name===currentBook&&chapter===currentChapter)+'">'+chapter+'</button>').join('');
    chapterList.scrollTop=0;
  }
  function showActiveOption(container){
    const button=$('[aria-pressed="true"]',container);if(!button){container.scrollTop=0;return;}
    const top=button.getBoundingClientRect().top-container.getBoundingClientRect().top+container.scrollTop;
    container.scrollTop=Math.max(0,top-(container.clientHeight-button.offsetHeight)/2);
  }
  function browse(){
    clearTimeout(queryTimer);setTab('browse');results=index.get(currentBook)?.chapters.get(currentChapter)||[];limit=1000;
    $('#bibleLocationLabel').textContent=currentBook+' '+currentChapter;
    $('#bibleStatus').textContent=currentBook+' · 第 '+currentChapter+' 章 · '+results.length+' 节';
    drawVerses();$('#bibleResults').scrollTop=0;
  }
  function search(){clearTimeout(queryTimer);setTab('search');const tokens=$('#bibleQuery').value.trim().split(/\s+/).map(normalize).filter(Boolean);limit=100;if(!tokens.length){results=[];$('#bibleStatus').textContent='空格分隔关键词，结果需同时匹配全部关键词';drawVerses();return;}results=verses.filter(v=>tokens.every(t=>v.normal.includes(t)||ordered(v.normal,t)));$('#bibleStatus').textContent='共找到 '+results.length+' 节 · 支持包含匹配和关键词字符顺序匹配';drawVerses();$('#bibleResults').scrollTop=0;}
  async function loadBible(){if(verses.length)return;if(loading)return loading;loading=(async()=>{const response=await fetch('data/Bible1.csv');if(!response.ok)throw new Error('经文数据加载失败');const rows=parseCSV(await response.text()),header=rows.shift();const field=name=>header.indexOf(name),testament=field('约名'),bi=field('卷名'),ci=field('章数'),vi=field('节数'),ti=field('内容');if([testament,bi,ci,vi,ti].some(x=>x<0))throw new Error('经文数据字段不完整');verses=rows.map((r,i)=>({id:i,testament:r[testament],book:r[bi],chapter:+r[ci],verse:+r[vi],text:r[ti]||'',normal:normalize((r[bi]||'')+(r[ti]||''))}));for(const v of verses){if(!index.has(v.book)){const b={name:v.book,testament:v.testament,chapters:new Map()};index.set(v.book,b);books.push(b);}const chapters=index.get(v.book).chapters;if(!chapters.has(v.chapter))chapters.set(v.chapter,[]);chapters.get(v.chapter).push(v);}currentBook=books[0]?.name||'';currentChapter=books[0]?.chapters.keys().next().value||0;fillBookColumns();pickerToggle.disabled=!currentBook;browse();})();try{await loading;}finally{loading=null;}}
  const toolBible=document.createElement('button');toolBible.className='format-btn';toolBible.id='bibleToolbarOpen';toolBible.title='查找圣经经文';toolBible.setAttribute('aria-label','圣经经文');toolBible.innerHTML=bookIcon+' 经文';$('.rich-toolbar').insertBefore(toolBible,$('#formatHint'));
  const openBible=async()=>{$('#bibleDialog').showModal();try{await loadBible();}catch(err){$('#bibleStatus').textContent=err.message;$('#bibleResults').innerHTML='<p class="bible-empty">加载失败，请关闭后重新打开。</p>';}};
  toolBible.onclick=openBible;$('#bibleClose').onclick=()=>$('#bibleDialog').close();
  document.querySelectorAll('[data-bible-tab]').forEach(b=>b.onclick=()=>{if(!verses.length)return;if(b.dataset.bibleTab==='search')search();else browse();});
  pickerToggle.onclick=()=>{
    if(!picker.hidden){closePicker();return;}
    picker.hidden=false;pickerToggle.setAttribute('aria-expanded','true');choosePickerBook(currentBook);
    [oldBooks,newBooks,chapterList].forEach(showActiveOption);
  };
  picker.onclick=e=>{
    const book=e.target.closest('[data-bible-book]'),chapter=e.target.closest('[data-bible-chapter]');
    if(book){choosePickerBook(book.dataset.bibleBook);return;}
    if(chapter){currentBook=pickerBook;currentChapter=+chapter.dataset.bibleChapter;closePicker(true);browse();}
  };
  $('#bibleDialog').addEventListener('click',e=>{if(!picker.hidden&&!e.target.closest('#biblePicker, #biblePickerToggle'))closePicker();});
  $('#bibleDialog').addEventListener('cancel',e=>{if(!picker.hidden){e.preventDefault();closePicker(true);}});
  $('#bibleSearchButton').onclick=search;$('#bibleQuery').oninput=()=>{clearTimeout(queryTimer);queryTimer=setTimeout(search,220);};$('#bibleQuery').onkeydown=e=>{if(e.key==='Enter'){clearTimeout(queryTimer);search();}};
  $('#bibleResults').onchange=e=>{if(!e.target.matches('[data-verse]'))return;const id=+e.target.dataset.verse;e.target.checked?selected.add(id):selected.delete(id);selectionStatus();};
  $('#bibleResults').onclick=e=>{const jump=e.target.closest('[data-jump]');if(jump){const v=verses[+jump.dataset.jump];currentBook=v.book;currentChapter=v.chapter;browse();const row=$('#verse-'+v.id);row?.classList.add('verse-target');row?.scrollIntoView({block:'center'});return;}if(e.target.id==='bibleMore'){limit+=100;const top=$('#bibleResults').scrollTop;drawVerses();$('#bibleResults').scrollTop=top;}};
  function clearBibleSelection(){selected.clear();$('#bibleResults').querySelectorAll('input:checked').forEach(x=>x.checked=false);selectionStatus();}
  $('#bibleClearSelection').onclick=clearBibleSelection;
  $('#bibleDialog').addEventListener('close',()=>{closePicker();clearBibleSelection();});
  closeOnBackdrop($('#bibleDialog'));
  $('#bibleCopy').onclick=async()=>{const text=[...selected].sort((a,b)=>a-b).map(id=>{const v=verses[id];return '【'+ref(v)+'】'+v.text;}).join('\n');try{await navigator.clipboard.writeText(text);app.toast('已复制 '+selected.size+' 节经文');}catch{const area=document.createElement('textarea');area.value=text;$('#bibleDialog').append(area);area.select();const ok=document.execCommand('copy');area.remove();app.toast(ok?'经文已复制':'复制失败，请允许剪贴板访问');}};
  drawLibrary();selectionStatus();
})();
