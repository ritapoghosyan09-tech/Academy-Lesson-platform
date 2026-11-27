# Browser checks

End-to-end checks in a real Chrome. They cover every admin and portal page at desktop (1440×900) and phone (390×844) sizes, plus the main flows:
- sign-in with `?next=`;
- lesson form validation and creation;
- approving a topic;
- the email preview and reschedule;
- custom messages;
- saving settings, the unsaved-changes guard and the test email;
- an instructor revising a topic.

They fail on any console error, page error or horizontal overflow.

These checks **change data**. Run them only against a disposable development database:

```bash
npm i -D puppeteer-core            # once; uses your installed Chrome (CHROME_PATH)
npm run build && npm start         # app on :4000 with the .env admin (admin@academy.local / local-dev-password)
node e2e/seed.mjs > e2e/ids.json   # demo instructors, lessons and submissions
node e2e/ui-check.mjs              # prints PASS/FAIL lines; screenshots go to e2e/screenshots/
node e2e/nav-check.mjs             # search, menus, sidebar collapse, mobile drawer
```

## Academy 2.4 acceptance check

On a **fresh** database (first start creates Academy 2.4 and its five lessons, nothing else):

```bash
npm run build && npm start
node e2e/academy-2-4-check.mjs     # groups, the five lessons, add/edit/delete instructor, assign + persistence, mobile/tablet
```
It temporarily adds one instructor on a reserved `example.test` address and deletes it again at the end.
