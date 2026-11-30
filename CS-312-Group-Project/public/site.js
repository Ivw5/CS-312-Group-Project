import { sampleRecipes } from './sample-recipes.js';

const recipeKey = 'stir-social.demo-recipes';
const nameKey = 'stir-social.demo-name';
const page = document.body.dataset.page;
const params = new URLSearchParams(location.search);
const find = selector => document.querySelector(selector);

function element(tag, content, className) {
    const node = document.createElement(tag);
    if (content) node.textContent = content;
    if (className) node.className = className;
    return node;
}

function link(label, href, className) {
    const node = element('a', label, className);
    node.href = href;
    return node;
}

function read(key, fallback) {
    try {
        return JSON.parse(localStorage.getItem(key)) ?? fallback;
    } catch {
        return fallback;
    }
}

const signedInName = read(nameKey, '');
const savedRecipes = read(recipeKey, []);
const recipes = [...savedRecipes, ...sampleRecipes];
const minutes = recipe => recipe.cooking_time + ' min';
const detailUrl = recipe => 'recipe.html?id=' + encodeURIComponent(recipe.id);

function photo(url, className = '') {
    if (!/^https?:\/\//i.test(url || '') || !URL.canParse(url)) return null;
    const image = element('img', '', className);
    image.src = url;
    image.alt = '';
    image.referrerPolicy = 'no-referrer';
    image.loading = 'lazy';
    return image;
}

function showCards(items) {
    const grid = find('#recipe-grid');
    for (const recipe of items) {
        const card = element('article', '', 'recipe-card');
        const art = element('div', '', 'recipe-art ' + (recipe.art || 'salad') + '-art');
        art.setAttribute('aria-hidden', 'true');
        art.append(photo(recipe.image_url) || element('span', recipe.emoji || '🍳', 'food-emoji'));

        const content = element('div', '', 'recipe-content');
        const heading = element('h3');
        heading.append(link(recipe.title, detailUrl(recipe)));
        content.append(element('p', recipe.cuisine.toUpperCase(), 'recipe-category'), heading);
        if (recipe.description) content.append(element('p', recipe.description));

        const meta = element('div', '', 'recipe-meta');
        meta.append(element('span', minutes(recipe)), element('span', recipe.difficulty, 'difficulty'));
        content.append(meta);
        card.append(art, content);
        grid.append(card);
    }
}

function showResults() {
    const query = (params.get('q') || '').trim().slice(0, 150);
    const cuisine = (params.get('cuisine') || '').toLowerCase();
    const difficulty = params.get('difficulty') || '';
    const time = params.get('time') || '';
    const ranges = { under30: [0, 29], '30to60': [30, 60], over60: [61, Infinity] };
    const [minimum, maximum] = Object.hasOwn(ranges, time) ? ranges[time] : [0, Infinity];
    const additionalCuisines = ['African', 'Chinese', 'French', 'Greek', 'Indian', 'Japanese', 'Korean', 'Spanish', 'Thai'];
    const cuisineNames = [...recipes.map(recipe => recipe.cuisine), ...additionalCuisines];
    const cuisines = new Map(cuisineNames.map(name => [name.toLowerCase(), name]));

    for (const name of [...cuisines.values()].sort((a, b) => a.localeCompare(b))) {
        find('#cuisine').add(new Option(name, name.toLowerCase()));
    }
    find('#q').value = query;
    find('#cuisine').value = cuisines.has(cuisine) ? cuisine : '';
    find('#difficulty').value = ['', 'easy', 'medium', 'hard'].includes(difficulty) ? difficulty : '';
    find('#time').value = Object.hasOwn(ranges, time) ? time : '';

    const matches = recipes.filter(recipe =>
        [recipe.title, recipe.ingredients, recipe.description, recipe.cuisine].join(' ').toLowerCase().includes(query.toLowerCase()) &&
        (!cuisine || recipe.cuisine.toLowerCase() === cuisine) &&
        (!difficulty || recipe.difficulty === difficulty) &&
        recipe.cooking_time >= minimum && recipe.cooking_time <= maximum
    );
    find('#results-title').textContent = query ? 'Results for “' + query + '”' : 'Recipe results';
    find('#results-status').textContent = matches.length ? matches.length + (matches.length === 1 ? ' recipe' : ' recipes') : 'No recipes match these filters.';
    showCards(matches);
}

function showDetail() {
    const container = find('#recipe-detail');
    const recipe = recipes.find(item => item.id === params.get('id'));
    if (!recipe) {
        container.append(element('h1', 'Recipe not found'), link('Browse recipes', 'recipes.html', 'button'));
        return;
    }

    document.title = recipe.title + ' | Stir Social';
    if (params.get('saved') === '1' && savedRecipes.includes(recipe)) {
        const message = element('p', 'Your recipe was saved in this browser.', 'recipe-feedback recipe-feedback-success');
        message.setAttribute('role', 'status');
        container.append(message);
    }
    const intro = element('section', '', 'recipe-intro');
    intro.append(element('p', recipe.cuisine.toUpperCase(), 'eyebrow'), element('h1', recipe.title));
    if (recipe.description) intro.append(element('p', recipe.description));

    const meta = element('div', '', 'recipe-meta detail-meta');
    meta.append(element('span', minutes(recipe)), element('span', recipe.difficulty, 'difficulty'));
    container.append(intro, meta);
    const image = photo(recipe.image_url, 'detail-photo');
    if (image) container.append(image);

    const detail = element('div', '', 'recipe-form detail-grid');
    for (const [title, text] of [['Ingredients', recipe.ingredients], ['Instructions', recipe.instructions]]) {
        const section = element('section');
        section.append(element('h2', title), element('p', text, 'recipe-text'));
        detail.append(section);
    }
    container.append(detail);
}

function saveRecipe(event) {
    event.preventDefault();
    const fields = Object.fromEntries(
        [...new FormData(event.currentTarget)].map(([name, value]) => [name, value.trim()])
    );
    const error = find('#recipe-error');
    if (!fields.title || !fields.ingredients || !fields.instructions || !fields.cuisine) {
        error.textContent = 'Fill in the recipe name, ingredients, instructions, and cuisine.';
        error.hidden = false;
        return;
    }
    if (fields.image_url && !photo(fields.image_url)) {
        error.textContent = 'Enter an HTTP or HTTPS photo URL.';
        error.hidden = false;
        return;
    }

    const recipe = {
        ...fields,
        id: 'local-' + crypto.randomUUID(),
        cooking_time: Number(fields.cooking_time),
        owner: signedInName
    };
    try {
        localStorage.setItem(recipeKey, JSON.stringify([recipe, ...savedRecipes]));
    } catch {
        error.textContent = 'This browser could not save the recipe. Check that site storage is available and try again.';
        error.hidden = false;
        return;
    }
    location.assign(detailUrl(recipe) + '&saved=1');
}

function logOut() {
    localStorage.removeItem(nameKey);
    location.assign('login.html?signedOut=1');
}

function updateAccountNavigation() {
    const login = find('.site-header nav a[href="login.html"]');
    if (!signedInName || !login) return;
    const button = element('button', 'Log out', 'nav-link');
    button.type = 'button';
    button.addEventListener('click', logOut);
    login.replaceWith(button);
}

function showProfile() {
    const profile = find('#profile');
    if (!signedInName) {
        profile.append(element('p', 'Log in to see recipes saved to your demo profile.'),
            link('Log in', 'login.html', 'button'));
        return;
    }

    const ownRecipes = savedRecipes.filter(recipe => recipe.owner === signedInName || !recipe.owner);
    profile.append(element('p', 'Signed in as ' + signedInName), element('h2', 'My recipes'));
    if (!ownRecipes.length) {
        profile.append(element('p', 'Your saved recipes will appear here.'), link('Add a recipe', 'addrecipe.html', 'button'));
    }
    showCards(ownRecipes);
}

updateAccountNavigation();
window.addEventListener('storage', event => {
    if (event.key === nameKey) location.reload();
});
window.addEventListener('pageshow', event => {
    if (event.persisted && read(nameKey, '') !== signedInName) location.reload();
});
if (page === 'index') showCards(recipes.slice(0, 3));
if (page === 'recipes') showResults();
if (page === 'recipe') showDetail();
if (page === 'profile') showProfile();
if (page === 'addrecipe') find('#recipe-form').addEventListener('submit', saveRecipe);
if (page === 'login' || page === 'register') {
    if (signedInName) location.replace('profile.html');
    if (params.get('signedOut') === '1') {
        find('#account-status').textContent = 'You have been logged out.';
    }
    const input = find('#display-name');
    input.addEventListener('input', () => input.setCustomValidity(''));
    find('#demo-form').addEventListener('submit', event => {
        event.preventDefault();
        const name = input.value.trim();
        if (!name) {
            input.setCustomValidity('Enter a display name.');
            input.reportValidity();
            return;
        }
        try {
            localStorage.setItem(nameKey, JSON.stringify(name));
        } catch {
            input.setCustomValidity('This browser could not save the demo profile.');
            input.reportValidity();
            return;
        }
        location.assign('profile.html');
    });
}
