# Target Tutors

[Live website](https://targettutors.co.za/) · [Development history](CHANGELOG.md)

Target Tutors provides individual and small-group academic support for South African learners. TimeShift Digital rebuilt the website so parents can find subjects and packages, submit a student application and sign a service agreement online. Tutors have a dedicated application flow.

## Project highlights

- Responsive public pages, a photo slideshow and mobile-specific image framing.
- Validated applications and service agreements with generated, signed PDFs.
- SQLite persistence with an in-memory development option and configurable email delivery.
- Canonical URLs, a sitemap and redirects from legacy Google-indexed pages.

## Run locally

With Node.js 24 LTS, run:

~~~sh
npm ci
npm run check
npm test
npm start
~~~

Open [localhost:3000](http://localhost:3000). Start with [the public pages](public/site/), [the website server](src/http/website-server.js) or [the test suite](test/). Development uses the in-memory store by default.

The public homepage in the final `v6.0.23` archive matches the live page byte for byte. The automated suite passed 92 tests in the portfolio checkout.
