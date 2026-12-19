import assert from 'node:assert/strict'
import { test } from 'node:test'
import { absolute, metadataFor, pages, siteConfig, structuredData } from '../lib/site.mjs'

test('indexing requires a configured public domain and a production build', () => {
  for (const host of [
    undefined,
    '',
    'http://127.0.0.1:3000',
    'http://localhost:3000',
    'http://[::1]',
    'https://drift.local',
    'http://192.168.1.2',
  ]) {
    assert.equal(siteConfig(host, true).indexable, false)
  }
  assert.equal(siteConfig('https://drift.example.com', false).indexable, false)
  assert.equal(siteConfig('https://drift.example.com/', true).indexable, true)
})

test('a canonical origin cannot contain sensitive or page-specific components', () => {
  for (const value of [
    'ftp://example.com',
    'https://name:secret@example.com',
    'https://example.com/api/',
    'https://example.com/?id=42',
    'https://example.com/#session',
  ]) {
    assert.throws(() => siteConfig(value, true), /SITE_URL/)
  }
})

test('player and guide have distinct metadata and consistent social previews', () => {
  assert.deepEqual(
    Object.values(pages).map((p) => p.path),
    ['/', '/guide'],
  )
  assert.notEqual(pages.home.title, pages.guide.title)
  assert.notEqual(pages.home.description, pages.guide.description)
  for (const [key, page] of Object.entries(pages)) {
    const { alternates, openGraph, twitter } = metadataFor(key)
    assert.equal(alternates.canonical, absolute(page.path))
    assert.equal(openGraph.url, alternates.canonical)
    assert.equal(openGraph.title, page.title)
    assert.equal(twitter.description, page.description)
    assert.equal(twitter.card, 'summary_large_image')
    assert.equal(twitter.images[0].url, absolute('/opengraph-image'))
    assert.deepEqual(twitter.images, openGraph.images)
  }
})

test('JSON-LD describes the public pages and links to the correct entities', () => {
  for (const key of ['home', 'guide']) {
    const data = JSON.parse(structuredData(key))
    assert.equal(data['@context'], 'https://schema.org')
    const [site, page, entity] = data['@graph']
    assert.equal(page.isPartOf['@id'], site['@id'])
    assert.equal(page.url, metadataFor(key).alternates.canonical)
    assert.equal(page.name, pages[key].title)
    if (key === 'home') {
      assert.equal(page.mainEntity['@id'], entity['@id'])
      assert.equal(entity['@type'], 'WebApplication')
    } else {
      assert.equal(page.breadcrumb['@id'], entity['@id'])
      assert.equal(entity['@type'], 'BreadcrumbList')
      assert.deepEqual(
        entity.itemListElement.map((item) => item.item),
        [site.url, page.url],
      )
    }
  }
})

test('player and guide metadata describe watching and downloading without developer setup text', () => {
  for (const page of ['home', 'guide']) {
    const text = structuredData(page)
    assert.match(text, /download/i)
    assert.doesNotMatch(text, /node\.js|npm |package\.json|set up drift|\.env|HTTP seeking/i)
  }
})
