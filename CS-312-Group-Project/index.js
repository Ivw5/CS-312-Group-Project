import 'dotenv/config';

import express from 'express';
import session from 'express-session';
import bcrypt from 'bcryptjs';
import pg from 'pg';
import { randomUUID } from 'node:crypto';
import { sampleRecipes } from './public/sample-recipes.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 3001);
const databaseUrl = process.env.DATABASE_URL;
const secret = process.env.SESSION_SECRET;
if (!databaseUrl || !secret || secret.length < 32) {
  console.error('Missing DATABASE_URL or SESSION_SECRET (at least 32 characters). Use the Docker setup in README_FULLSTACK.md.');
  process.exit(1);
}
const pool = new pg.Pool({ connectionString: databaseUrl, max: 10 });
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '60kb' }));
app.use(express.urlencoded({ extended: false, limit: '60kb' }));

// Persist session IDs in PostgreSQL so logins survive app restarts.
class PostgresSessionStore extends session.Store {
  constructor(p) { super(); this.pool = p; }
  get(sid, cb) {
    this.pool.query('SELECT sess FROM stir_sessions WHERE sid=$1 AND expire>now()', [sid])
      .then(r => cb(null, r.rows[0]?.sess || null)).catch(cb);
  }
  set(sid, sess, cb) {
    const expiration = sess.cookie?.expires ? new Date(sess.cookie.expires) : new Date(Date.now() + 6*60*60*1000);
    this.pool.query(`INSERT INTO stir_sessions(sid,sess,expire) VALUES($1,$2::jsonb,$3)
       ON CONFLICT(sid) DO UPDATE SET sess=EXCLUDED.sess, expire=EXCLUDED.expire`, [sid, JSON.stringify(sess), expiration])
      .then(() => cb?.(null)).catch(err => cb?.(err));
  }
  destroy(sid, cb) {
    this.pool.query('DELETE FROM stir_sessions WHERE sid=$1',[sid])
      .then(() => cb?.(null)).catch(err => cb?.(err));
  }
  touch(sid, sess, cb) {
    const expiration = sess.cookie?.expires ? new Date(sess.cookie.expires) : new Date(Date.now() + 6*60*60*1000);
    this.pool.query('UPDATE stir_sessions SET expire=$2 WHERE sid=$1', [sid,expiration])
      .then(() => cb?.(null)).catch(err => cb?.(err));
  }
}
app.use(session({
  name: 'stir.sid', secret, store: new PostgresSessionStore(pool),
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: false, maxAge: 6*60*60*1000 }
}));
app.use(express.static(path.join(root,'public'), { index: 'index.html' }));
app.get('/profile', (_req,res)=>res.redirect('/profile.html'));
app.get('/addrecipe', (_req,res)=>res.redirect('/addrecipe.html'));
app.get('/recipes', (_req,res)=>res.redirect('/recipes.html'));

const wrap = fn => (req,res,next) => Promise.resolve(fn(req,res,next)).catch(next);
const safeUser = u => ({id:u.id,name:u.name,email:u.email});
const loggedIn = (req,res,next) => req.session.userId ? next() : res.status(401).json({error:'Log in first.'});
const userQuery = `SELECT id,name,email FROM stir_users WHERE id=$1`;
const userFor = async req => (await pool.query(userQuery,[req.session.userId])).rows[0];
async function owned(req,res,next) {
  const r=await pool.query('SELECT * FROM stir_recipes WHERE id::text=$1',[req.params.id]);
  if (!r.rows.length) return res.status(404).json({error:'Recipe not found.'});
  if (r.rows[0].owner_id !== req.session.userId) return res.status(403).json({error:'Only the recipe owner can change it.'});
  req.recipe=r.rows[0];next();
}
const recipeOut = r => ({
  id:r.id,title:r.title,ingredients:r.ingredients,instructions:r.instructions,
  cuisine:r.cuisine,difficulty:r.difficulty,cooking_time:r.cooking_time,image_url:r.image_url,
  ownerId:r.owner_id,owner:r.owner || 'Stir Social',createdAt:r.created_at
});
const recipeSelect = `SELECT r.*, u.name AS owner FROM stir_recipes r LEFT JOIN stir_users u ON u.id=r.owner_id`;
function recipeFields(b) {
  const title=typeof b.title==='string'?b.title.trim():'';
  const ingredients=typeof b.ingredients==='string'?b.ingredients.trim():'';
  const instructions=typeof b.instructions==='string'?b.instructions.trim():'';
  const cuisine=typeof b.cuisine==='string'?b.cuisine.trim():'';
  const difficulty=typeof b.difficulty==='string'?b.difficulty:'';
  const cooking_time=Number(b.cooking_time);
  const image_url=typeof b.image_url==='string'?b.image_url.trim():'';
  if (!title || title.length>150 || !ingredients || ingredients.length>10000 || !instructions || instructions.length>20000 ||
      !cuisine || cuisine.length>80 || !['easy','medium','hard'].includes(difficulty) ||
      !Number.isInteger(cooking_time) || cooking_time<1 || cooking_time>10080 || image_url.length>2048 ||
      (image_url && !/^https?:\/\//i.test(image_url))) return null;
  return {title,ingredients,instructions,cuisine,difficulty,cooking_time,image_url};
}
app.get('/api/health', wrap(async (_req,res) => {await pool.query('SELECT 1');res.json({ok:true,storage:'postgresql'});}));
app.get('/api/me', wrap(async (req,res) => {
  if (!req.session.userId) return res.json({user:null});
  const u=await userFor(req);res.json({user:u? safeUser(u):null});
}));
app.post('/api/signup', wrap(async(req,res,next)=>{
  const name=typeof req.body.name==='string'?req.body.name.trim():'';
  const email=typeof req.body.email==='string'?req.body.email.trim().toLowerCase():'';
  const password=req.body.password;
  if (!name||name.length>60||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||
      typeof password!=='string'||password.length<8||password.length>72)
    return res.status(400).json({error:'Enter a name, valid email, and password of 8–72 characters.'});
  const hash=await bcrypt.hash(password,12);
  const r=await pool.query(`INSERT INTO stir_users(id,name,email,password_hash) VALUES($1,$2,$3,$4)
     ON CONFLICT(email) DO NOTHING RETURNING id,name,email`,[randomUUID(),name,email,hash]);
  if (!r.rows.length) return res.status(409).json({error:'Email already registered.'});
  req.session.regenerate(err => {
    if(err)return next(err);
    req.session.userId=r.rows[0].id;
    req.session.save(err=>err?next(err):res.status(201).json({user:safeUser(r.rows[0])}));
  });
}));
app.post('/api/login',wrap(async(req,res,next)=>{
  const email=typeof req.body.email==='string'?req.body.email.trim().toLowerCase():'';
  const r=await pool.query('SELECT * FROM stir_users WHERE email=$1',[email]);
  const u=r.rows[0];
  if(!u||typeof req.body.password!=='string'||!await bcrypt.compare(req.body.password,u.password_hash))
    return res.status(401).json({error:'Incorrect email or password.'});
  req.session.regenerate(err=>{
    if(err)return next(err);
    req.session.userId=u.id;
    req.session.save(err=>err?next(err):res.json({user:safeUser(u)}));
  });
}));
app.post('/api/logout',(req,res,next)=>req.session.destroy(err=>{
  if(err)return next(err);
  res.clearCookie('stir.sid');res.json({success:true});
}));
app.get('/api/recipes',wrap(async(_req,res)=>{
  const r=await pool.query(`${recipeSelect} ORDER BY r.created_at DESC`);
  res.json({recipes:r.rows.map(recipeOut)});
}));
app.post('/api/recipes',loggedIn,wrap(async(req,res)=>{
  const f=recipeFields(req.body);if(!f)return res.status(400).json({error:'Invalid recipe fields.'});
  const r=await pool.query(`INSERT INTO stir_recipes(id,owner_id,title,ingredients,instructions,cuisine,difficulty,cooking_time,image_url)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,[randomUUID(),req.session.userId,...Object.values(f)]);
  const u=await userFor(req);
  res.status(201).json({recipe:recipeOut({...r.rows[0],owner:u.name})});
}));
app.put('/api/recipes/:id',loggedIn,wrap(owned),wrap(async(req,res)=>{
  const f=recipeFields(req.body);if(!f)return res.status(400).json({error:'Invalid recipe fields.'});
  const r=await pool.query(`UPDATE stir_recipes SET title=$2,ingredients=$3,instructions=$4,cuisine=$5,
    difficulty=$6,cooking_time=$7,image_url=$8 WHERE id=$1 RETURNING *`,[req.recipe.id,...Object.values(f)]);
  const u=await userFor(req);res.json({recipe:recipeOut({...r.rows[0],owner:u.name})});
}));
app.delete('/api/recipes/:id',loggedIn,wrap(owned),wrap(async(req,res)=>{
  await pool.query('DELETE FROM stir_recipes WHERE id=$1',[req.recipe.id]);res.json({success:true});
}));
app.get('/api/profile',loggedIn,wrap(async(req,res)=>{
  const u=await userFor(req);
  const [r,s]=await Promise.all([
    pool.query(`${recipeSelect} WHERE r.owner_id=$1 ORDER BY r.created_at DESC`,[u.id]),
    pool.query('SELECT recipe_id FROM stir_saved WHERE user_id=$1',[u.id])
  ]);
  res.json({user:safeUser(u),uploads:r.rows.map(recipeOut),savedIds:s.rows.map(x=>x.recipe_id)});
}));
app.get('/api/saved',loggedIn,wrap(async(req,res)=>{
  const r=await pool.query('SELECT recipe_id FROM stir_saved WHERE user_id=$1',[req.session.userId]);
  res.json({ids:r.rows.map(x=>x.recipe_id)});
}));
app.post('/api/saved/:id',loggedIn,wrap(async(req,res)=>{
  const r=await pool.query(`INSERT INTO stir_saved(user_id,recipe_id)
   SELECT $1,id FROM stir_recipes WHERE id::text=$2 ON CONFLICT DO NOTHING RETURNING recipe_id`,[req.session.userId,req.params.id]);
  if(!r.rows.length) {
    const e=await pool.query('SELECT id FROM stir_recipes WHERE id::text=$1',[req.params.id]);
    if(!e.rows.length)return res.status(404).json({error:'Recipe not found.'});
  }
  res.json({saved:true});
}));
app.delete('/api/saved/:id',loggedIn,wrap(async(req,res)=>{
  await pool.query('DELETE FROM stir_saved WHERE user_id=$1 AND recipe_id::text=$2',[req.session.userId,req.params.id]);
  res.json({saved:false});
}));
app.get('/api/feedback/:id',wrap(async(req,res)=>{
  const [r,c]=await Promise.all([
    pool.query('SELECT AVG(stars)::float AS average, COUNT(*)::int AS count FROM stir_ratings WHERE recipe_id::text=$1',[req.params.id]),
    pool.query(`SELECT c.id,c.text,c.created_at,u.name AS author FROM stir_comments c
     JOIN stir_users u ON u.id=c.user_id WHERE c.recipe_id::text=$1 ORDER BY c.created_at DESC`,[req.params.id])
  ]);
  res.json({average:r.rows[0].average,count:r.rows[0].count,comments:c.rows});
}));
app.post('/api/feedback/:id/rating',loggedIn,wrap(async(req,res)=>{
  const stars=Number(req.body.stars);
  if(!Number.isInteger(stars)||stars<1||stars>5)return res.status(400).json({error:'Rating must be 1–5.'});
  const r=await pool.query(`INSERT INTO stir_ratings(user_id,recipe_id,stars)
    SELECT $1,id,$3 FROM stir_recipes WHERE id::text=$2
    ON CONFLICT(user_id,recipe_id) DO UPDATE SET stars=EXCLUDED.stars RETURNING recipe_id`,[req.session.userId,req.params.id,stars]);
  if(!r.rows.length)return res.status(404).json({error:'Recipe not found.'});
  res.json({success:true});
}));
app.post('/api/feedback/:id/comments',loggedIn,wrap(async(req,res)=>{
  const text=typeof req.body.text==='string'?req.body.text.trim():'';
  if(!text||text.length>2000)return res.status(400).json({error:'Comment must be 1–2000 characters.'});
  const r=await pool.query(`INSERT INTO stir_comments(id,user_id,recipe_id,text)
    SELECT $1,$2,id,$4 FROM stir_recipes WHERE id::text=$3 RETURNING id`,[randomUUID(),req.session.userId,req.params.id,text]);
  if(!r.rows.length)return res.status(404).json({error:'Recipe not found.'});
  res.status(201).json({success:true});
}));
app.use((err,_req,res,_next)=>{
  console.error('Request failed:',err.message);
  if (err.code==='22P02')return res.status(404).json({error:'Invalid or missing record.'});
  res.status(500).json({error:'Unexpected server error.'});
});
async function start() {
  const schema=await fs.readFile(path.join(root,'db','schema.sql'),'utf8');
  for(let i=0;i<30;i++) {
    try {await pool.query('SELECT 1');break;}
    catch(err) {if(i===29)throw err;await new Promise(r=>setTimeout(r,1000));}
  }
  await pool.query(schema);
  // Seed the team's four example recipes in the real database once.
  const count = await pool.query('SELECT COUNT(*)::int AS count FROM stir_recipes');
  if (count.rows[0].count === 0) {
    for (const [i, r] of sampleRecipes.entries()) {
      const id = `11111111-1111-4111-8111-${String(i+1).padStart(12,'0')}`;
      await pool.query(`INSERT INTO stir_recipes(id,owner_id,title,ingredients,instructions,cuisine,difficulty,cooking_time,image_url)
        VALUES($1,NULL,$2,$3,$4,$5,$6,$7,'') ON CONFLICT(id) DO NOTHING`,
        [id,r.title,r.ingredients,r.instructions,r.cuisine,r.difficulty,r.cooking_time]);
    }
  }
  app.listen(port,'0.0.0.0',()=>console.log(`Stir Social SQL ready on http://localhost:${port}`));
}
start().catch(err=>{console.error('Database setup failed:',err.message);process.exit(1);});
