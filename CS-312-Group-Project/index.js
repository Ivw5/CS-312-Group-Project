console.log("Starting RecipeSharing server...");

import express from 'express'
const app = express();

import path from 'path'

import pg from 'pg'

import session from 'express-session'

const RecipeSharing = new pg.Client({
    user: 'postgres',
    host: 'localhost',
    database: 'RecipeSharing',
    password: 'IzzyNAU1',
    port: 5432
});

RecipeSharing.connect();

import bodyParser from 'body-parser'
import { dirname } from 'path'
import { fileURLToPath } from 'url'
const __dirname = dirname(fileURLToPath(import.meta.url))

const port = 3001

app.use(express.static(path.join(__dirname, 'public'), {
    index: false
}));

app.use(express.urlencoded({ extended: true }));


app.set('views', path.join(__dirname, 'views'));
app.set('view engine', 'ejs');

app.get('/', (req, res) => {
    console.log('Rendering file:', path.join(__dirname, 'views', 'index.ejs'));
    res.render('index');
});

app.get('/profile', (_req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'profile.html'));
});

app.get('/addrecipe', (req, res) => {
    res.render('addrecipe', {
        values: {},
        error: '',
        success: req.query.saved === '1'
    });
});

app.post('/addrecipe', async (req, res) => {
    const fields = ['title', 'ingredients', 'instructions', 'cuisine', 'cooking_time', 'difficulty'];
    const values = Object.fromEntries(fields.map((field) => [
        field, typeof req.body?.[field] === 'string' ? req.body[field].trim() : ''
    ]));
    const cookTime = Number(values.cooking_time);
    const errors = [];

    if (!values.title || values.title.length > 150) {
        errors.push('Enter a recipe name of 1 to 150 characters.');
    }
    if (!values.ingredients || !values.instructions) {
        errors.push('Include both ingredients and instructions.');
    }
    if (!values.cuisine || values.cuisine.length > 80) {
        errors.push('Enter a cuisine of 1 to 80 characters.');
    }
    if (!/^\d+$/.test(values.cooking_time) || !Number.isInteger(cookTime) || cookTime < 1 || cookTime > 10080) {
        errors.push('Cooking time must be a whole number from 1 to 10080 minutes.');
    }
    if (!['easy', 'medium', 'hard'].includes(values.difficulty)) {
        errors.push('Choose Easy, Medium, or Hard.');
    }
    if (errors.length) {
        return res.status(400).render('addrecipe', {
            values, error: errors.join(' '), success: false
        });
    }

    try {
        // Anonymous submissions are temporary until login supplies a user ID.
        // Parameter placeholders keep submitted text separate from SQL.
        await RecipeSharing.query(
            `INSERT INTO public.recipes
                (user_id, title, ingredients, instructions, cuisine, cook_time, difficult)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [null, values.title, values.ingredients, values.instructions,
                values.cuisine, cookTime, values.difficulty]
        );
        return res.redirect(303, '/addrecipe?saved=1');
    } catch (error) {
        console.error('Recipe save failed:', error.code || 'unknown');
        return res.status(500).render('addrecipe', {
            values,
            error: 'Your recipe could not be saved. Your entries are still here; please try again.',
            success: false
        });
    }
});

app.listen(port, () => {
  console.log(`Listening on port ${port}`)
})