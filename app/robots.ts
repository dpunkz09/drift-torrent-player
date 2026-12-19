import type { MetadataRoute } from 'next'
import { absolute, indexable } from '../lib/site.mjs'

export default function robots(): MetadataRoute.Robots {
  if (!indexable) return { rules: { userAgent: '*', disallow: '/' } }
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/api/', '/Afterglow.mp4', '/downloads'] },
    sitemap: absolute('/sitemap.xml'),
  }
}
