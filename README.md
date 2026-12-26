# Company search

**Find a company by its name, an old name or its company number, even with a spelling mistake.**

A take-home project for FileSure, over its sample list of 600 made-up companies. It is one page of plain
HTML, CSS and JavaScript, with nothing to build. Searching needs no account.

**Live page: [company-search-three.vercel.app](https://company-search-three.vercel.app/)**

![Typing a misspelt name, an old name, part of a company number, and a name that isn't in the list](docs/screenshots/demo.gif)

## Try these

Each one opens on the live page.

| Search for this | What you get |
| --- | --- |
| [`wasundara stils`](https://company-search-three.vercel.app/?q=wasundara+stils) | Vasundhra Steels. The page shows how it read the name and marks the letters it changed. |
| [`everline foods`](https://company-search-three.vercel.app/?q=everline+foods) | Quillon Agro India, which used to be called Everline Foods. |
| [`100685`](https://company-search-three.vercel.app/?q=100685) | The one company whose number ends that way. |
| [`U16488TG1997PTC100686`](https://company-search-three.vercel.app/?q=U16488TG1997PTC100686) | "No company has the number…", then the one that is a digit away. |
| [`manthan logistics 1997`](https://company-search-three.vercel.app/?q=manthan+logistics+1997) | One company out of seven with that name. A state or a status works too. |
| [`Invoice from Manthan Logistics Pvt Ltd, CIN: U16488TG1997PTC100685, Hyderabad 500001`](https://company-search-three.vercel.app/?q=Invoice+from+Manthan+Logistics+Pvt+Ltd%2C+CIN%3A+U16488TG1997PTC100685%2C+Hyderabad+500001) | The company number, picked out of the text. |
| [`manthan bakery`](https://company-search-three.vercel.app/?q=manthan+bakery) | Nothing, and why: no company has "bakery" in its name. It offers `manthan`, which finds 33. |

## The hard part is not the spelling

**308 of the 600 companies share their exact name with at least one other company.** Five different
companies are called Manthan Logistics Private Limited. A search that finds the right name can still
show you the wrong company, so the page treats that as the normal case.

![Five companies called Manthan Logistics Private Limited, with one of them open beside the list](docs/screenshots/same-name.png)

- **In the list**, a name is said once. Under it is one line for each company that has it, with the
  state, year, status and number in columns. No two companies in this list share all of name, state, year and status.
- **Beside the list**, the company you picked is shown in full, with its namesakes placed on a line of
  years. Pick another one and the record changes while the list stays where it was.
- **Under the company number**, each of its six parts points at what it means.

## When nothing matches

The page says which word was the problem and what to do next. It has already run the searches it
suggests, so they always find something.

![No company matches "manthan bakery". The page suggests "manthan", which finds 33 companies](docs/screenshots/nothing-matches.png)

## Check a whole list

Paste up to 500 names or numbers from Excel or an email. Each line gets an answer, such as found, not found or
"2 companies fit. Choose one". The answers download as a file that opens in Excel.

![Six pasted lines: three found, two to look at, one not found](docs/screenshots/check-a-list.png)

## Save companies, with a private note

People who sign in can keep companies with a note on each, and see them on any device.

![Three saved companies, each with a note](docs/screenshots/saved.png)

## On a phone

The list and the company take turns on the screen, and the phone's Back button returns to the same place in the list.

<p>
  <img src="docs/screenshots/phone-list.png" width="49%" alt="The list on a phone">
  <img src="docs/screenshots/phone-company.png" width="49%" alt="One company on a phone">
</p>

## How the search works

The search is one file, [`public/js/search.js`](public/js/search.js), with no page code in it.

1. **Fix the words.** The whole list uses only 59 different words: 40 in the names, and 19 in the states and
   statuses. Each typed word is compared with all of them, by spelling and by sound, so `wasundara stils`
   becomes `vasundhra steels`.
2. **Keep the companies that have every word** in the name they have now, or in the one they had before.
3. **Rank them.** Rare words count for more than common ones. "Private", "Limited" and "India" only
   nudge the order, so `Pvt Ltd` never hides a match.

**Company numbers take their own path.** Any part of a number works, a full number is picked out of pasted
text, and a mistyped one shows the closest match and says that it isn't exact.

When the search changes, ignores or guesses something, the page says so.

**How well it works.** The tests break every company name in the list at random. With one slip in each of the
first two words, the right company still came out in the first group at least 99.8% of the time, over five
different sets of typos.

## Decisions

| Decision | Why |
| --- | --- |
| The company list is a file, not a database table | It is small and the same for everyone, so the browser downloads it once and results appear as you type. In Firestore, 600 companies cost 600 reads per visit, so the free 50,000 reads a day would be gone after 83 visits. Firestore can't search for misspelt words either. |
| No framework and no build step | It is one page with three views. The code you read is the code that runs, and a first visit on a phone downloads about 80 KB. |
| Accounts never get in the way of searching | Firebase is only downloaded when someone signs in, or was signed in last time. If it is down, the search still works. |
| The search, the filters and the picked company are in the address | So any of them can be sent to someone as a link, and the Back button works. |

**What would change for the full company register:** a list that long can't be sent to every
browser, so the search would have to move to a server.

## Run it

You need [Node](https://nodejs.org) 22 or newer. There is nothing to install.

```
git clone https://github.com/krohank/company-search.git
cd company-search
npm start
```

Then open http://localhost:4173.

To try accounts without a Firebase project, run a pretend Firebase on your computer. It needs Java 25,
and nothing you save there is kept.

```
npm install
npm run start:local
```

## Tests

```
npm test
npm run test:rules     (needs npm install and Java 25)
```

| Tests | What they check |
| --- | --- |
| `search.test.js` | Misspellings, old names, companies that share a name, partial numbers, pasted text, nonsense, and real companies that aren't in the list and must not be matched |
| `typos-*.test.js` | Every company name and number in the list, broken at random. A fixed seed makes failures repeatable. Set `SEED` to try others |
| `check.test.js` | Pasted lists and downloaded files |
| `page.test.js` | Every script, id and icon the code asks for exists |
| `rules/rules.test.js` | The real database rules, in Firebase's own emulator. It tries to read, change and list someone else's companies, and to store things that aren't companies |

## Where the data lives

```
Vercel    sends the page and companies.csv
Browser   does the searching
Firebase  signs people in and keeps what they saved
```

There is no server of our own. Each person has one Firestore document, `companySearch/{their id}`:

```json
{
  "saved": {
    "U16488TG1997PTC100685": {
      "name": "Manthan Logistics Private Limited",
      "note": "Ask for the 2025 return",
      "savedAt": "2026-12-26T06:10:00.000Z"
    }
  }
}
```

Opening the page costs one read however many companies are saved, saving a whole list is one write, and
deleting an account deletes one document.

The browser talks to the database directly, so [`firestore.rules`](firestore.rules) is the real lock. You can
read and change your own document and nothing else, and it can only hold up to 500 company numbers with
notes. The settings in `firebase-config.js` are not secret. They only say which project to use.

<details>
<summary><b>Put it online</b></summary>

<br>

**Firebase** (the free Spark plan is enough), at https://console.firebase.google.com

1. Create a project, or use one you have. This page keeps to its own collection, `companySearch`.
2. Firestore Database: create it in **production mode**, in `asia-south1` (Mumbai). The place can't be
   changed later. Skip this if the project has a database.
3. Firestore Database > Rules. In a new project, paste in the whole of `firestore.rules`. If another app uses the
   database, add only the block marked "Company search" to the rules that are there, and don't use
   `firebase deploy`, which replaces them all.
4. If you share the project, look for rules in the other app that say only `request.auth != null`. They let
   in everyone who is signed in, and anyone can create an account on this page. Fix those before the next step.
5. Authentication: turn on **Email/Password** and **Google**.
6. Project settings > Your apps: add a web app and copy its config into `public/js/firebase-config.js`.

**Vercel**, at https://vercel.com/new

7. Import the GitHub repository and deploy. `vercel.json` already says that there is nothing to build
   and that the site is the `public` folder.
8. Back in Firebase, Authentication > Settings > Authorized domains: add your `….vercel.app` address.
   Google sign-in is refused until you do.

While `firebaseConfig` is `null`, the page hides everything about accounts and the rest works, so
the Firebase steps can also come later.

</details>

<details>
<summary><b>What each file does</b></summary>

<br>

| File | What it does |
| --- | --- |
| `public/index.html` | The page and the two account windows |
| `public/styles.css` | All the styling. Colours and type follow filesure.in |
| `public/js/app.js` | Keeps track of the search, filters and picked company, and redraws the page |
| `public/js/search.js` | The search engine |
| `public/js/list.js` | The left side: companies that match, or what to try next |
| `public/js/record.js` | The right side: one company in full, and the guide shown before a search |
| `public/js/filters.js` | Status and state |
| `public/js/messages.js` | What the page says when it corrects a search or finds nothing |
| `public/js/check.js` | Decides the answer for each line of a pasted list, with no page code in it |
| `public/js/check-view.js` | The "Check a list" screen |
| `public/js/firebase.js` | Connects to Firebase when it is needed |
| `public/js/account.js` | Who is signed in, and what they saved |
| `public/js/account-dialogs.js` | The windows for signing in and looking after the account |
| `public/js/data.js` | Reads and writes CSV, formats dates and rupees |
| `public/js/dom.js` | Small helpers for building the page |
| `firestore.rules` | Who may read and change what |
| `vercel.json` | Where the site is, and its security headers |
| `scripts/serve.js` | A local server that sends the same headers as Vercel |

</details>

## Credits

Geist typeface (SIL Open Font License, see `public/assets/fonts/LICENSE.txt`). Icons from Tabler Icons
(MIT). The FileSure logo belongs to FileSure, and the Google logo to Google.
