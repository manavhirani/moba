# Lane clash

A one-lane MOBA prototype in plain HTML, CSS and JavaScript. There is no build step.

## Run

Open `index.html` in a browser. As an alternative, run `python3 -m http.server` and open `http://localhost:8000`.

## Files

- `index.html`: page and menus
- `style.css`: interface style
- `game.js`: tuning values (top of the file), rules, computer hero, drawing and input

## Engine experiment (`engine/`)

An abstract match engine with no graphics, used to test rules before the design is final. It needs only Node.js.

- `node --test engine/*.test.mjs`: tests
- `cd engine && node lab.mjs 12`: win rates between computer strategies
- `cd engine && node tune.mjs 45`: search for better rule numbers
- `cd engine && node evolve.mjs 35`: improve player logic programs for different block limits
- `cd engine && node evolution.mjs 40 commit`: test of modular evolution over 72 decisions (`free`, `commit`, `commit+upkeep`)
