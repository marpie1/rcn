# RCN plugins for Federated Wiki

Plugins from the ReLocalize Creativity Network (RCN), a network for neighborhood-scale community development. Each one puts a drawing, map, chart or record on a [Federated Wiki](https://fed.wiki.org) page.

Marc Pierson with Claude (Anthropic), 2026.

## The plugins

| Folder | What it puts on a wiki page |
|---|---|
| [wiki-plugin-evsm](wiki-plugin-evsm) | Answers to an e-VSM survey, drawn as eleven spheres. e-VSM is the extended Viable System Model |
| [wiki-plugin-mechblocks](wiki-plugin-mechblocks) | Ward Cunningham's Mech scripts, edited as blocks |
| [wiki-plugin-rcn-table](wiki-plugin-rcn-table) | A table of records. Its name on npm is `wiki-plugin-rcntable` |
| [wiki-plugin-rcnabm](wiki-plugin-rcnabm) | A simulated town, run under today's rules and under changed rules |
| [wiki-plugin-rcnmap](wiki-plugin-rcnmap) | A small map of places and the ties between them |
| [wiki-plugin-rcnsd](wiki-plugin-rcnsd) | A System Dynamics model that runs on the page |
| [wiki-plugin-rcnspc](wiki-plugin-rcnspc) | A process behavior chart |
| [wiki-plugin-rcntimeline](wiki-plugin-rcntimeline) | A timeline, with the links between its parts |
| [wiki-plugin-vester](wiki-plugin-vester) | The roles variables play in a Vester sensitivity model |
| [sodoto/plugins/wiki-plugin-sodoto-badge](sodoto/plugins/wiki-plugin-sodoto-badge) | A badge for SODOTO: See One, Do One, Teach One |
| [sodoto/plugins/wiki-plugin-sodoto-signin](sodoto/plugins/wiki-plugin-sodoto-signin) | Sign-in for the owner of a SODOTO portfolio |

Three more have their own repositories: [Graph](https://github.com/marpie1/wiki-plugin-rcngraph), [Outliner](https://github.com/marpie1/wiki-plugin-rcnoutliner) and [Calendar](https://github.com/marpie1/wiki-plugin-rcncalendar).

## Installing

The nine `wiki-plugin-` folders at the top level are on npm. On a wiki server, for example:

```
npm install -g wiki-plugin-rcnmap
```

Then restart the wiki. The two SODOTO plugins are not on npm.

## Building

Some folders have a `build.js`. It gathers code from RCN tools that are not in this repository, so it does not run here. The built plugin is already in each `client` folder and works as it is. For the same reason, two tests do not run here: `roles.test.js` for Vester and `smoke.test.js` for SODOTO sign-in.

## Licence

Software: [MIT](LICENSE). The text of the "About" pages: [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Mech Blocks includes Ward Cunningham's Mech interpreter, also MIT; see [its licence](wiki-plugin-mechblocks/vendor/mech/LICENSE).
