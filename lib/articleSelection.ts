import { ArticlesRepository } from './db/articles';
import { Article } from './db/types';

export class ArticleSelector {
  private articlesRepo = new ArticlesRepository();

  /**
   * Select articles for a puzzle, preferring the least-used ones.
   *
   * Never-used articles always come first. Once the pool is exhausted the
   * selector falls back to the next-least-used tier, so the game cycles through
   * the pool again instead of failing.
   */
  async selectUnusedArticles(count: number = 10, excludeIds: number[] = []): Promise<Article[]> {
    const excludeSet = new Set(excludeIds);
    const candidates = (await this.articlesRepo.getRandomUnusedArticles(5000))
      .filter(article => !excludeSet.has(article.id));

    if (candidates.length < count) {
      throw new Error(
        `Insufficient articles available. Need ${count}, but only ${candidates.length} candidates remain.`
      );
    }

    return ArticleSelector.pickLeastUsed(candidates, count);
  }

  /** Take `count` articles, lowest used_count first, random within each tier. */
  static pickLeastUsed(articles: Article[], count: number): Article[] {
    const tiers = new Map<number, Article[]>();
    for (const article of articles) {
      const tier = tiers.get(article.used_count) ?? [];
      tier.push(article);
      tiers.set(article.used_count, tier);
    }

    const ordered = [...tiers.keys()]
      .sort((a, b) => a - b)
      .flatMap(usedCount => ArticleSelector.shuffle(tiers.get(usedCount)!));

    return ordered.slice(0, count);
  }

  private static shuffle<T>(array: T[]): T[] {
    const result = [...array];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }
}
