import { ArticleSelector } from '../lib/articleSelection'
import { Article } from '../lib/db/types'

const mockGetRandom = jest.fn()
jest.mock('../lib/db/articles', () => ({
  ArticlesRepository: jest.fn().mockImplementation(() => ({
    getRandomUnusedArticles: mockGetRandom,
  })),
}))

const article = (id: number, used_count: number): Article => ({
  id,
  title: `Article ${id}`,
  wikipedia_url: `https://en.wikipedia.org/wiki/Article_${id}`,
  used_count,
  created_at: new Date('2025-01-01'),
})

describe('ArticleSelector', () => {
  beforeEach(() => mockGetRandom.mockReset())

  it('prefers never-used articles', async () => {
    mockGetRandom.mockResolvedValue([
      article(1, 1), article(2, 0), article(3, 2), article(4, 0), article(5, 1),
    ])
    const picked = await new ArticleSelector().selectUnusedArticles(2)
    expect(picked.map(a => a.id).sort()).toEqual([2, 4])
  })

  it('falls back to least-used articles when the unused pool is exhausted', async () => {
    mockGetRandom.mockResolvedValue([
      article(1, 3), article(2, 1), article(3, 2), article(4, 1), article(5, 1),
    ])
    const picked = await new ArticleSelector().selectUnusedArticles(4)
    expect(picked.slice(0, 3).map(a => a.id).sort()).toEqual([2, 4, 5])
    expect(picked[3].id).toBe(3)
  })

  it('respects excluded ids', async () => {
    mockGetRandom.mockResolvedValue([article(1, 0), article(2, 0), article(3, 1)])
    const picked = await new ArticleSelector().selectUnusedArticles(2, [1])
    expect(picked.map(a => a.id)).toEqual([2, 3])
  })

  it('throws when there are not enough candidates at all', async () => {
    mockGetRandom.mockResolvedValue([article(1, 0)])
    await expect(new ArticleSelector().selectUnusedArticles(2)).rejects.toThrow(/Insufficient/)
  })
})
