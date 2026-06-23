import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

// API data and algorithms
import { ALL_MOVIES, STATIC_RATINGS } from './src/data/ratings';
import {
  getUserBasedRecommendations,
  getItemBasedRecommendations,
  getContentBasedUserRecommendations,
  getHybridRecommendations,
  getContentBasedSimilarMovies
} from './server/recommender';
import { runEvaluation } from './server/evaluator';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function startServer() {
  const app = express();
  app.use(express.json());

  // --- API Endpoints ---

  // 1. GET /api/movies -> List all movies with genres and avg ratings
  app.get('/api/movies', (req, res) => {
    res.json(ALL_MOVIES);
  });

  // 2. GET /api/users -> List user IDs with their top-rated movies
  app.get('/api/users', (req, res) => {
    const usersList = [];
    for (let uId = 1; uId <= 50; uId++) {
      const history = STATIC_RATINGS.filter((r) => r.userId === uId)
        .map((r) => {
          const m = ALL_MOVIES.find((movie) => movie.id === r.movieId);
          return {
            movieId: r.movieId,
            title: m ? m.title : `Movie ${r.movieId}`,
            genres: m ? m.genres : [],
            rating: r.rating
          };
        })
        .sort((a, b) => b.rating - a.rating);

      const avgRating = history.length > 0 
        ? history.reduce((sum, h) => sum + h.rating, 0) / history.length 
        : 3.5;

      usersList.push({
        id: uId,
        watchedCount: history.length,
        avgRating: Math.round(avgRating * 100) / 100,
        history: history.slice(0, 10)
      });
    }

    res.json(usersList);
  });

  // Get specific user details
  app.get('/api/users/:user_id', (req, res) => {
    const userId = parseInt(req.params.user_id, 10);
    if (isNaN(userId) || userId < 1 || userId > 50) {
      return res.status(404).json({ error: 'User not found' });
    }

    const history = STATIC_RATINGS.filter((r) => r.userId === userId)
      .map((r) => {
        const m = ALL_MOVIES.find((movie) => movie.id === r.movieId);
        return {
          movieId: r.movieId,
          title: m ? m.title : `Movie ${r.movieId}`,
          genres: m ? m.genres : [],
          rating: r.rating
        };
      })
      .sort((a, b) => b.rating - a.rating);

    const avgRating = history.length > 0
      ? history.reduce((sum, h) => sum + h.rating, 0) / history.length
      : 3.5;

    // Determine top 3 preference genres
    const genreCounts: { [gen: string]: number } = {};
    history.forEach((h) => {
      h.genres.forEach((g) => {
        genreCounts[g] = (genreCounts[g] || 0) + 1;
      });
    });
    const topGenres = Object.entries(genreCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([g]) => g);

    res.json({
      id: userId,
      watchedCount: history.length,
      avgRating: Math.round(avgRating * 100) / 100,
      topGenres,
      history
    });
  });

  // 3. GET /api/recommend/collaborative/:user_id -> User-based or Item-based recommendations
  app.get('/api/recommend/collaborative/:user_id', (req, res) => {
    const userId = parseInt(req.params.user_id, 10);
    const type = req.query.type as string; // 'user' or 'item'
    if (isNaN(userId) || userId < 1 || userId > 50) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (type === 'item') {
      const recs = getItemBasedRecommendations(userId);
      res.json(recs);
    } else {
      const recs = getUserBasedRecommendations(userId);
      res.json(recs);
    }
  });

  // 4. GET /api/recommend/content/:movie_id -> Content-based similar movies
  app.get('/api/recommend/content/:movie_id', (req, res) => {
    const movieId = parseInt(req.params.movie_id, 10);
    if (isNaN(movieId)) {
      return res.status(400).json({ error: 'Invalid movie ID' });
    }
    const recs = getContentBasedSimilarMovies(movieId);
    res.json(recs);
  });

  // Content Recommendations for user profile
  app.get('/api/recommend/content-user/:user_id', (req, res) => {
    const userId = parseInt(req.params.user_id, 10);
    if (isNaN(userId) || userId < 1 || userId > 50) {
      return res.status(404).json({ error: 'User not found' });
    }
    const recs = getContentBasedUserRecommendations(userId);
    res.json(recs);
  });

  // 5. GET /api/recommend/hybrid/:user_id -> Combined recommendations
  app.get('/api/recommend/hybrid/:user_id', (req, res) => {
    const userId = parseInt(req.params.user_id, 10);
    if (isNaN(userId) || userId < 1 || userId > 50) {
      return res.status(404).json({ error: 'User not found' });
    }
    const recs = getHybridRecommendations(userId);
    res.json(recs);
  });

  // 6. GET /api/evaluate -> Return precision, recall, F1, RMSE for all algorithms
  app.get('/api/evaluate', (req, res) => {
    try {
      const evaluation = runEvaluation();
      res.json(evaluation);
    } catch (e: any) {
      res.status(500).json({ error: e.message || 'Evaluation failed' });
    }
  });

  // Serve SPA frontend
  const isProd = process.env.NODE_ENV === 'production' || process.env.BUILD_PROD === 'true';
  if (isProd) {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist/index.html'));
    });
  } else {
    // Dev with Vite integration middleware
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  }

  const port = process.env.PORT || 3000;
  app.listen(port, () => {
    console.log(`CineMatch Multi-Algorithm Server active on port ${port}`);
  });
}

startServer();
