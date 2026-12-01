
const page = document.body.dataset.page;
const query = new URLSearchParams(location.search);
const find = s => document.querySelector(s);
let user = null;
let recipes = [];
let savedIds = [];

const make = (tag, text, cls) => {
  const e = document.createElement(tag);
  if (text !== undefined && text !== null) e.textContent = String(text);
  if (cls) e.className = cls;
  return e;
};
const link = (text, href, cls) => { const a = make('a', text, cls); a.href = href; return a; };
const detailUrl = r => 'recipe.html?id=' + encodeURIComponent(r.id);
function showError(message, selector = '#account-status') {
  const node = find(selector);
  if (node) { node.textContent = message; node.hidden = false; }
  else alert(message);
}
async function api(url, method = 'GET', body) {
  let response;
  try {
    response = await fetch(url, {
      method, credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined
    });
  } catch { throw new Error('Could not reach the server.'); }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || `Request failed (${response.status}).`);
  return payload;
}
async function load() {
  const [me, list] = await Promise.all([api('/api/me'), api('/api/recipes')]);
  user = me.user;
  recipes = list.recipes;
  if (user) savedIds = (await api('/api/saved')).ids;
}
function updateNav() {
  for (const anchor of document.querySelectorAll('a[href="login.html"]')) {
    if (user) {
      const b = make('button', 'Log out', 'nav-link');
      b.type = 'button';
      b.addEventListener('click', async () => {
        try { await api('/api/logout', 'POST'); location.href = 'login.html'; }
        catch (e) { alert(e.message); }
      });
      anchor.replaceWith(b);
    }
  }
}
function picture(recipe) {
  if (recipe.image_url && /^https?:\/\//.test(recipe.image_url)) {
    const image = make('img'); image.src = recipe.image_url; image.alt = '';
    image.loading = 'lazy'; image.referrerPolicy = 'no-referrer'; return image;
  }
  return make('span', recipe.emoji || '🍲', 'food-emoji');
}
function cards(items, grid) {
  if (!grid) return;
  grid.replaceChildren();
  if (!items.length) { grid.append(make('p', 'No recipes to show yet.')); return; }
  for (const r of items) {
    const card = make('article', null, 'recipe-card');
    const art = make('div', null, 'recipe-art ' + (r.art || 'salad') + '-art');
    art.append(picture(r));
    const content = make('div', null, 'recipe-content');
    const title = make('h3'); title.append(link(r.title, detailUrl(r)));
    const meta = make('div', null, 'recipe-meta');
    meta.append(make('span', `${r.cooking_time} min`), make('span', r.difficulty));
    content.append(make('p', r.cuisine.toUpperCase(), 'recipe-category'), title, meta);
    if (r.description) content.append(make('p', r.description));
    card.append(art, content); grid.append(card);
  }
}
function showResults() {
  const q = (query.get('q') || '').trim().slice(0,150).toLowerCase();
  const cuisine = (query.get('cuisine') || '').toLowerCase();
  const time = query.get('time') || '';
  const difficulty = query.get('difficulty') || '';
  const options = [...new Set(recipes.map(r => r.cuisine))].sort();
  const cuisineSelect = find('#cuisine');
  for (const c of options) cuisineSelect.add(new Option(c, c.toLowerCase()));
  find('#q').value = q;
  cuisineSelect.value = cuisine;
  find('#difficulty').value = difficulty;
  find('#time').value = time;
  const found = recipes.filter(r => {
    const haystack = [r.title, r.ingredients, r.cuisine, r.description].join(' ').toLowerCase();
    const n = Number(r.cooking_time);
    return haystack.includes(q) && (!cuisine || r.cuisine.toLowerCase() === cuisine) &&
      (!difficulty || r.difficulty === difficulty) &&
      (!time || (time === 'under30' && n < 30) || (time === '30to60' && n >= 30 && n <= 60) || (time === 'over60' && n > 60));
  });
  find('#results-title').textContent = q ? `Results for “${q}”` : 'Recipe results';
  find('#results-status').textContent = `${found.length} recipe(s) found`;
  cards(found, find('#recipe-grid'));
}
function input(label, name, value = '', kind = 'input') {
  const p = make('p');
  const l = make('label', label + ' ');
  const el = make(kind); el.name = name; el.value = value; el.required = true;
  if (kind === 'input') el.type = 'text';
  l.append(el); p.append(l); return p;
}
function recipeEdit(r) {
  const panel = make('section', null, 'recipe-form');
  const title = make('h2', 'Edit your recipe'); panel.append(title);
  const form = make('form');
  for (const [label, field, kind] of [['Title','title','input'], ['Ingredients','ingredients','textarea'],['Instructions','instructions','textarea'],['Cuisine','cuisine','input'], ['Cooking time (minutes)','cooking_time','input']]) {
    const p = input(label,field, r[field],kind);
    if (field === 'cooking_time') p.querySelector('input').type = 'number';
    form.append(p);
  }
  const p = make('p'); p.append(make('label','Difficulty '));
  const select = make('select'); select.name = 'difficulty';
  for (const d of ['easy','medium','hard']) select.add(new Option(d,d)); select.value = r.difficulty;
  p.append(select); form.append(p);
  const save = make('button','Save edits','button'); save.type = 'submit'; form.append(save);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(form));
    fields.cooking_time = Number(fields.cooking_time);
    fields.image_url = r.image_url || '';
    try { await api('/api/recipes/'+encodeURIComponent(r.id),'PUT',fields); location.reload(); }
    catch (err) { alert(err.message); }
  });
  panel.append(form); return panel;
}
async function showDetail() {
  const r = recipes.find(x => x.id === query.get('id'));
  const root = find('#recipe-detail');
  if (!r) { root.append(make('h1','Recipe not found')); return; }
  document.title = r.title + ' | Stir Social';
  root.append(make('p',r.cuisine.toUpperCase(),'eyebrow'),make('h1',r.title),make('p',`${r.cooking_time} min · ${r.difficulty}`));
  if (r.image_url) root.append(picture(r));
  for (const [heading,text] of [['Ingredients',r.ingredients],['Instructions',r.instructions]]) {
    root.append(make('h2',heading),make('p',text,'recipe-text'));
  }
  const save = make('button',savedIds.includes(r.id) ? 'Remove bookmark' : 'Save recipe','button');
  save.type='button';
  if (!user) save.textContent='Log in to save recipe';
  save.addEventListener('click',async()=>{
    if (!user) {location.href='login.html';return;}
    try {
      const wasSaved=savedIds.includes(r.id);
      await api('/api/saved/'+encodeURIComponent(r.id),wasSaved?'DELETE':'POST');
      savedIds=wasSaved?savedIds.filter(id=>id!==r.id):[...savedIds,r.id];
      save.textContent=wasSaved?'Save recipe':'Remove bookmark';
    } catch(e){alert(e.message);}
  });
  root.append(save);
  if (user && r.ownerId === user.id) {
    const editToggle=make('button','Edit my recipe','button'); editToggle.type='button';
    editToggle.addEventListener('click',()=>{editToggle.remove();root.append(recipeEdit(r));});
    const del=make('button','Delete my recipe','button'); del.type='button';
    del.addEventListener('click',async()=>{
      if (!confirm('Delete this recipe?'))return;
      try {await api('/api/recipes/'+encodeURIComponent(r.id),'DELETE');location.href='recipes.html';}
      catch(e){alert(e.message);}
    });
    root.append(editToggle,del);
  }
  const feedback=make('section'); feedback.append(make('h2','Ratings and comments'));
  async function refreshFeedback() {
    const data=await api('/api/feedback/'+encodeURIComponent(r.id));
    panel.textContent=data.average===null?'No ratings yet':`${data.average.toFixed(1)} / 5 from ${data.count} rating(s)`;
    comments.replaceChildren(...data.comments.map(c=>make('p',`${c.author}: ${c.text}`)));
  }
  const panel=make('p');const comments=make('div');
  feedback.append(panel,comments);
  if (user) {
    const ratingForm=make('form');
    const select=make('select'); select.name='stars';
    for(let i=1;i<=5;i++)select.add(new Option(`${i} star${i===1?'':'s'}`,String(i)));
    ratingForm.append(select,make('button','Rate','button'));
    ratingForm.addEventListener('submit',async e=>{e.preventDefault();try{await api('/api/feedback/'+encodeURIComponent(r.id)+'/rating','POST',{stars:Number(select.value)});await refreshFeedback();}catch(err){alert(err.message);}});
    const commentForm=make('form');const text=make('textarea');text.placeholder='Write a comment';text.required=true;
    commentForm.append(text,make('button','Post comment','button'));
    commentForm.addEventListener('submit',async e=>{e.preventDefault();try{await api('/api/feedback/'+encodeURIComponent(r.id)+'/comments','POST',{text:text.value});text.value='';await refreshFeedback();}catch(err){alert(err.message);}});
    feedback.append(ratingForm,commentForm);
  }
  root.append(feedback); await refreshFeedback();
}
async function showProfile() {
  const container=find('#profile');
  if (!user) {container.append(make('p','Log in to see your profile.'),link('Log in','login.html','button'));return;}
  const data=await api('/api/profile');
  container.append(make('h2',`Welcome, ${data.user.name}`),make('p',data.user.email),make('h2','My uploaded recipes'));
  cards(data.uploads,find('#recipe-grid'));
  container.append(make('h2','Saved recipes'));
  const savedGrid=make('div',null,'recipe-grid');container.append(savedGrid);
  cards(recipes.filter(r=>data.savedIds.includes(r.id)),savedGrid);
}
function bindAccount() {
  if (user) {location.href='profile.html';return;}
  const form=find('#phase2-account-form'); if(!form)return;
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    const data=Object.fromEntries(new FormData(form));
    try {await api(page==='register'?'/api/signup':'/api/login','POST',data);location.href='profile.html';}
    catch(err){showError(err.message);}
  });
}
function bindRecipeForm() {
  const form=find('#recipe-form'); if(!form)return;
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    if (!user) {location.href='login.html';return;}
    const fields=Object.fromEntries(new FormData(form));
    fields.cooking_time=Number(fields.cooking_time);
    try {const result=await api('/api/recipes','POST',fields);location.href=detailUrl(result.recipe);}
    catch(err){showError(err.message,'#recipe-error');}
  });
}
async function main() {
  try {await load();updateNav();
    if(page==='index')cards(recipes.slice(0,3),find('#recipe-grid'));
    if(page==='recipes')showResults();
    if(page==='recipe')await showDetail();
    if(page==='profile')await showProfile();
    if(page==='login'||page==='register')bindAccount();
    if(page==='addrecipe')bindRecipeForm();
  }catch(err){console.error(err);showError(err.message,'#recipe-error');}
}
main();
