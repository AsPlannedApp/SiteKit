# SiteKit

SiteKit is a small, modular starting point for a personal website. Pick the sections that feel like you, add your own words and images, and generate a fast static site you can host almost anywhere.

| Mobile                                                                   | Light                                                                   | Dark                                                                  |
|--------------------------------------------------------------------------|-------------------------------------------------------------------------|-----------------------------------------------------------------------|
| ![SiteKit homepage on a mobile screen](./docs/images/sitekit-mobile.png) | ![SiteKit homepage in its light theme](./docs/images/sitekit-light.png) | ![SiteKit homepage in its dark theme](./docs/images/sitekit-dark.png) | 

There is no framework or server to maintain after generation—just an `index.html` file and its `assets/` folder.

## Make it yours

1. Add your name, tagline, description, and real website URL to `site.config.json`.
2. Choose your sections and arrange them in `modules.order`.
3. Replace the sample content in each section's `modules/<name>/content.json`.
4. Put that section's images and downloads in its `assets/` folder.

Removing a name from `modules.order` hides that section. Moving a name changes its position on the page, in the navigation, and in the hero index.

## See it locally

Use the Node version in `.nvmrc` and the npm version in `packageManager`.

```bash
nvm install
nvm use
npm ci
npm run check
npm run generate
```

Open `index.html` in your browser. When you publish, upload both `index.html` and the generated root `assets/` folder.

## Publish the demo on GitHub Pages

The included Pages workflow rebuilds and publishes the demo whenever `main` is pushed. In the repository settings, choose **Pages → Build and deployment → Source → GitHub Actions** once, then push normally.

To assemble the same deployable site locally:

```bash
npm run build:pages
```

The command writes only `index.html` and its generated `assets/` tree to the ignored `dist/` directory. Asset URLs stay relative, so they work both locally and at the `/SiteKit/` GitHub Pages project path.

## Choose your sections

- [Blog](./modules/blog/README.md) — share recent writing from an Atom or RSS feed.
- [Git Contributions](./modules/git-contributions/README.md) — bring projects, public activity, and gists together.
- [Photo Album](./modules/photo-album/README.md) — make a responsive Polaroid-style photo wall.
- [Job History](./modules/job-history/README.md) — tell your career story as a timeline.
- [YouTube](./modules/youtube/README.md) — collect videos, talks, demos, and related links.
- [Press](./modules/press/README.md) — display publications, downloads, and tutorials.
- [Learning](./modules/learning/README.md) — show certifications, courses, and achievements.

The header, introduction, footer, metadata, fonts, and icons come automatically.

In `modules/footer/content.json`, set `sitekitBadge` to `true` for the
illustrated SiteKit credit and `validatorBadges` to `true` for the W3C HTML
and CSS links. The validators use `seo.canonicalUrl` and are omitted when it
is unset. The links open the checkers for the published page.

Set `email` in the same file to add a contact link. The footer shows the address
at 540px and wider and an envelope icon below 540px.

## Themes and finishing touches

Choose the `default` or `asplanned` theme in `site.config.json`. Dark mode follows the visitor's system preference, can be changed from the header, and remembers their choice.

Optional finishing touches live under `extensions`:

```json
{
  "extensions": {
    "dark-mode": true,
    "og-meta": true,
    "favicon": true,
    "app-icon": true
  }
}
```

- `dark-mode` adds the light/dark switch when the chosen theme supports it.
- `og-meta` creates a social-sharing image. Set a real `seo.canonicalUrl` before publishing, or use `seo.ogImage` for your own image.
- `favicon` and `app-icon` create browser and home-screen artwork. Replace their 1024×1024 source images, then generate again.
- Set `extensions.font-veil` to `true` to show a brief blur while the theme's web heading font loads. The veil has a timeout and is skipped on system-font themes.

### Optional icon placeholders

Add `icon-placeholders.json` beside `site.config.json` to show emoji while the
Tabler icon font loads. Use a generic fallback and override individual Tabler
classes as needed.

The public demo includes a mapping for its icons. Remove the file to use
Tabler alone.

```json
{
  "fallback": "▫️",
  "icons": { "ti-brand-github": "💻" },
  "previewOnly": false
}
```

Set `previewOnly` to `true` to keep the emoji visible without requesting the
Tabler font. Without the file, SiteKit uses its usual Tabler rendering.
Navigation and video actions keep their text labels while placeholders are
active so a generic emoji never has to identify a destination.

## A little more detail

Blog and contribution sources are fetched while SiteKit generates the page, so visitors immediately receive complete content. The browser then refreshes public blog, contribution, and gist sources when possible. If any source is unavailable, SiteKit keeps the generated or saved fallback content visible. Leave a source URL empty when you prefer fully authored content.

The most useful commands are:

```bash
npm run check              # check configuration, content, and assets
npm test                   # run the test suite
npm run generate           # rebuild the site
npm run docs:screenshots   # refresh the README screenshots
```

The root `index.html` and `assets/` directory are generated files. Make changes in `site.config.json` and the module folders instead of editing generated output by hand.

Want to build or adapt a module? The public contract, schemas, asset rules, and data lifecycle are in [Architecture and module authoring](./docs/architecture.md).

SiteKit is under active development and licensed under GPL-2.0.
