import type { MetadataRoute } from 'next'
import { absolute, indexable, pages } from '../lib/site.mjs'

export default function sitemap(): MetadataRoute.Sitemap {
  return indexable ? Object.values(pages).map((page) => ({ url: absolute(page.path) })) : []
}
