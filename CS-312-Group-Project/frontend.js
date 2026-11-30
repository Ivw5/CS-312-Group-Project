import express from 'express';
import { fileURLToPath } from 'node:url';

const app = express();
const port = Number(process.env.FRONTEND_PORT || 3000);
const publicDir = fileURLToPath(new URL('./public/', import.meta.url));

app.get('/profile', (_req, res) => {
    res.sendFile('profile.html', { root: publicDir });
});

app.use(express.static(publicDir));
app.use((req, res) => res.status(404).type('text').send('Page not found'));
app.listen(port, 'localhost', () => console.log('Stir Social frontend: http://localhost:' + port));
