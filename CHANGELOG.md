# [5.0.0](https://github.com/devshire-inc/allye-plugin/compare/v4.2.0...v5.0.0) (2027-01-01)


### Bug Fixes

* **codex:** call Live only when its marketplace is the known one ([d9c6c27](https://github.com/devshire-inc/allye-plugin/commit/d9c6c27ffab545c3398aa48c43fbbd188cab0714))
* give the changed Codex Live plugin its own version ([c6890b5](https://github.com/devshire-inc/allye-plugin/commit/c6890b54d1db50de51c8c7ed18ded00efaed0b3c))
* keep look-alike paths and old git sources out of the package replacement ([d445efd](https://github.com/devshire-inc/allye-plugin/commit/d445efdc930f8e01342dadbf28dd12799d0f0775))
* release and install the plugin from devshire-inc/allye-plugin ([6f1ad8e](https://github.com/devshire-inc/allye-plugin/commit/6f1ad8e6961c36552ccab06cb5c47fc1a143702a))


### Features

* publish the npm packages as @allye/pi and @allye/opencode ([46198e3](https://github.com/devshire-inc/allye-plugin/commit/46198e365a0c53d22c73d69eea9e812d16bbe3fc))


### BREAKING CHANGES

* the npm packages allye-pi and allye-opencode are replaced by @allye/pi and @allye/opencode. Follow the install guide of your tool once.

Co-authored-by: OpenBot <335604065+openbotgit[bot]@users.noreply.github.com>

# [4.2.0](https://github.com/allye-app/allye-plugin/compare/v4.1.0...v4.2.0) (2026-12-29)


### Bug Fixes

* **opencode:** accept only plain brace groups as placeable search patterns (ALY-356) ([9f68f04](https://github.com/allye-app/allye-plugin/commit/9f68f040b80575d7d1bf5f33442121d13b19f905))
* **opencode:** notice a forced end of the npm process, allow more time for preferences, record the real run (ALY-356) ([b961050](https://github.com/allye-app/allye-plugin/commit/b96105058bf8f21e36b2cb0b8e609d24061fd6d3))
* **opencode:** treat unplaceable search patterns as high risk (ALY-356) ([cecaa5d](https://github.com/allye-app/allye-plugin/commit/cecaa5d3fb74474d02a7dba159f53f462a46b101))


### Features

* **opencode:** answer OpenCode permissions and questions from Allye: script way in and choice mapping (ALY-356) ([17072ac](https://github.com/allye-app/allye-plugin/commit/17072acfb221ed0696da5a285f5d47c38f3c1232))
* **opencode:** report sessions to Live, load pinned preferences and add the pairing command (ALY-356) ([0291ee4](https://github.com/allye-app/allye-plugin/commit/0291ee41c3f3f33457544fa8c08970dfa48cfe40))
* **opencode:** ship the hook scripts in the package and teach the reporter the OpenCode names (ALY-356) ([4c17c87](https://github.com/allye-app/allye-plugin/commit/4c17c872aab3bec574319b6cf3de8c6f39e5d777))
* **opencode:** wait for answers from Allye and apply them in OpenCode (ALY-356) ([d9f5bfd](https://github.com/allye-app/allye-plugin/commit/d9f5bfd95c47a3591ba573b53ac9bac3f82009c3))

# [4.1.0](https://github.com/allye-app/allye-plugin/compare/v4.0.0...v4.1.0) (2026-12-29)


### Features

* **codex:** add the Allye Live plugin for Codex, its setup and guides (ALY-354) ([d5c4eff](https://github.com/allye-app/allye-plugin/commit/d5c4eff8cf4e0baa8be3048d46c9b7ca23b0fbcc))
* **hooks:** keep the client kind with the credential and report Codex sessions (ALY-354) ([d4febcb](https://github.com/allye-app/allye-plugin/commit/d4febcbbbbc3a22c22040ceb3c4adaf41c4dc7e8))

# [4.0.0](https://github.com/allye-app/allye-plugin/compare/v3.5.0...v4.0.0) (2026-12-29)


### Bug Fixes

* **opencode:** review findings, real run record and documentation (ALY-355) ([7f11a47](https://github.com/allye-app/allye-plugin/commit/7f11a47c6f7bdeb4468c4930953b064f38637aba))
* **opencode:** skill path and /bridge command on OpenCode 2 (ALY-355) ([94c86ac](https://github.com/allye-app/allye-plugin/commit/94c86ac90dee629e6b108fe515d283ab17ea040c))


### Features

* **opencode:** install, update and set up Allye on OpenCode 2 (ALY-355) ([686bc89](https://github.com/allye-app/allye-plugin/commit/686bc897e348dd5e70ad73ea631e3ffc1e01e193))
* **opencode:** the plugin works on OpenCode 2 (ALY-355) ([3c0d5a8](https://github.com/allye-app/allye-plugin/commit/3c0d5a835ac90d16656545bd5fa93b1819c54c86))


### BREAKING CHANGES

* **opencode:** OpenCode older than 1.18.29 needs the last 3.x release of Allye.

Co-authored-by: OpenBot <335604065+openbotgit[bot]@users.noreply.github.com>

# [3.5.0](https://github.com/allye-app/allye-plugin/compare/v3.4.1...v3.5.0) (2026-12-28)


### Bug Fixes

* **opencode:** a new pattern under the new id cancels no narrower old rule (ALY-359) ([14951eb](https://github.com/allye-app/allye-plugin/commit/14951ebebff0c0d00d263c6caf54d99b528df2a3))
* **opencode:** a wildcard under the new id no longer overrides an old specific permission (ALY-359) ([cf1bbde](https://github.com/allye-app/allye-plugin/commit/cf1bbde716cd43de3a203e672cdd27ca310d6f5d))
* **opencode:** keep narrower rules when both ids set permissions (ALY-359) ([dce8435](https://github.com/allye-app/allye-plugin/commit/dce84353d0f190813c88c51669df6262d6662311))


### Features

* **crew:** name the Bridge agent ids after the crew names users see (ALY-359) ([cee3134](https://github.com/allye-app/allye-plugin/commit/cee313449244d853fd994fc290f4745bb3bcc3b9))

## [3.4.1](https://github.com/allye-app/allye-plugin/compare/v3.4.0...v3.4.1) (2026-12-28)


### Bug Fixes

* **setup:** correct the Live consent text and states after review (ALY-347) ([5e049e8](https://github.com/allye-app/allye-plugin/commit/5e049e8594dcd538176f1b77978757ec0449605a))
* **setup:** keep questions plain while the account is unconfirmed (ALY-347) ([74f3d2a](https://github.com/allye-app/allye-plugin/commit/74f3d2a89b7ababc51d08ee5d3e309b60c22b8cc))
* **setup:** offer Live in the guided setup and say where it stands (ALY-347) ([dd83f18](https://github.com/allye-app/allye-plugin/commit/dd83f181a393a01f8120988f1bd51ec14a6642a2))

# [3.4.0](https://github.com/allye-app/allye-plugin/compare/v3.3.0...v3.4.0) (2026-12-28)


### Bug Fixes

* **bridge:** a lower number after the measurement is said and logged again; clearer words of the choice (ALY-330.2) ([e2a0133](https://github.com/allye-app/allye-plugin/commit/e2a0133ae9fdfab9134eaf392f86f6724e25e844))


### Features

* **bridge:** the Commander judges before each wave how many Engineers are worth it (ALY-330.2) ([95bc840](https://github.com/allye-app/allye-plugin/commit/95bc840d49bf51dd4dcc03db5e8d46c7b7bf8602))
* **tracks:** put tracks of a wave together for one Engineer (ALY-330.1) ([050d61f](https://github.com/allye-app/allye-plugin/commit/050d61fe62573b0ec184501931bacc23eb1a272e))

# [3.3.0](https://github.com/allye-app/allye-plugin/compare/v3.2.0...v3.3.0) (2026-12-28)


### Bug Fixes

* **setup:** a connection is added only when none is there, and hidden or half-read entries stop the setup (ALY-329) ([8072205](https://github.com/allye-app/allye-plugin/commit/8072205ea96b4557a6fe7542ac36f9681e9327fb))
* **setup:** escaped names, comments in OpenCode settings, failed lists and open intents (ALY-329.1) ([961d756](https://github.com/allye-app/allye-plugin/commit/961d7563858147510807451871fca74aa9e51aa5))
* **setup:** no entry can hide behind a comment or a placeholder in OpenCode settings (ALY-329.1) ([84883b0](https://github.com/allye-app/allye-plugin/commit/84883b0214dd2fe7adf4c000534154449d532fe8))
* **setup:** one tested script looks for Allye, also in project folders; a yes fits only what was shown (ALY-329.1, ALY-329.2) ([a94d475](https://github.com/allye-app/allye-plugin/commit/a94d4754a728ef767bd3376f9f598fe5f3bc1b7b))


### Features

* **setup:** guided project setup for Claude Code, Codex, OpenCode, Pi and OMP (ALY-329.1) ([f42c6b0](https://github.com/allye-app/allye-plugin/commit/f42c6b089adc962a39d5117acd86caf2cabd8689))
* **setup:** the Codex guides ask before they replace an entry named allye (ALY-329) ([caa14e3](https://github.com/allye-app/allye-plugin/commit/caa14e385c064ff7a4ecda05e8e4c8bffbdb9f92))

# [3.2.0](https://github.com/allye-app/allye-plugin/compare/v3.1.0...v3.2.0) (2026-12-28)


### Bug Fixes

* **bridge:** corrections of the final review: no task built twice, no ignored file or amended commit lost in an undo (ALY-328) ([a27487b](https://github.com/allye-app/allye-plugin/commit/a27487b95036b778013d276836a7c9dc5dbf60bf))
* **tracks:** one Engineer when the table of harnesses cannot be read (ALY-328.2) ([08503a7](https://github.com/allye-app/allye-plugin/commit/08503a7785f63e7e53cde102233d33808d3a31ea))
* **tracks:** undo works in one call after a check changed a file, and a resume has a rule for each stop (ALY-328.4) ([07312b1](https://github.com/allye-app/allye-plugin/commit/07312b1829c80251fc8065ebf709be746915523d))


### Features

* **bridge:** plans record every order as a dependency and name the tasks that run alone (ALY-328.3) ([c794bbe](https://github.com/allye-app/allye-plugin/commit/c794bbe78e41d1c09b3283d9648945655e696ec0))
* **bridge:** several Engineers build independent tracks of one spec, in every harness (ALY-328.4) ([9e43ebe](https://github.com/allye-app/allye-plugin/commit/9e43ebe1921f3bddb64b738f1d2d1cf9a8443ddf))
* **install:** every harness gets the track rules and scripts (ALY-328.5) ([df19c62](https://github.com/allye-app/allye-plugin/commit/df19c625b3a003d1a48121fcfa20c1f650f9b0a3))
* **running:** one claim owns any number of track copies, each recorded before it is made (ALY-328.8) ([df772d8](https://github.com/allye-app/allye-plugin/commit/df772d872f9d4b5a94f0ec42db37817bc5491335))
* **tracks:** compute what is built at the same time, and merge or undo one track (ALY-328.2) ([0561a1d](https://github.com/allye-app/allye-plugin/commit/0561a1d01013d2fdc9b0965c07b1e1ffc22ebe92))

# [3.1.0](https://github.com/allye-app/allye-plugin/compare/v3.0.1...v3.1.0) (2026-12-28)


### Bug Fixes

* **openbot:** check all tools first and offer to install Node.js ([8e0943b](https://github.com/allye-app/allye-plugin/commit/8e0943bd9aae2ed2dec9c2dac82eb751c8d347ac))
* **openbot:** close the review and first-run findings ([2805bf6](https://github.com/allye-app/allye-plugin/commit/2805bf6e016aec130f1faacd84bd2e16b2d9cc48))
* **openbot:** close the review findings of the Node.js install ([2069309](https://github.com/allye-app/allye-plugin/commit/2069309e30f1b1122ed5798f2e5edf048a97e33e))
* **openbot:** compare the connections of each bot and name what is not compared ([315da8b](https://github.com/allye-app/allye-plugin/commit/315da8bbea3efc4c033fc2b864c8aa5cd16b6fd1))
* **openbot:** follow what the first full setup run showed ([e99a583](https://github.com/allye-app/allye-plugin/commit/e99a58392c8fa1dc26b06ee5525474e8aa694cd5))
* **openbot:** stopped or refused clones, links of other projects, clearer first answer ([da39803](https://github.com/allye-app/allye-plugin/commit/da39803abe7ff1b5fd18bef7c9cd766cd7c2a10f))


### Features

* **openbot:** set up one Commander per project, one thread per spec ([3e92c81](https://github.com/allye-app/allye-plugin/commit/3e92c81daaf93d670ddf17d61adfcab14ced7d13))
* **openbot:** shorter setup with three answers, spec links and real spec status ([f705c2d](https://github.com/allye-app/allye-plugin/commit/f705c2de9cd594cc97791a470b6dea48b1e0afa3))

## [3.0.1](https://github.com/allye-app/allye-plugin/compare/v3.0.0...v3.0.1) (2026-12-27)


### Bug Fixes

* **codex:** install from the real release archives ([2a5513f](https://github.com/allye-app/allye-plugin/commit/2a5513fdcf4e52bfc93bc754b511ec29db951dc3))

# [3.0.0](https://github.com/allye-app/allye-plugin/compare/v2.18.0...v3.0.0) (2026-12-27)


### Bug Fixes

* **bridge:** check the mission folder before its log is read ([bc0a9b7](https://github.com/allye-app/allye-plugin/commit/bc0a9b7e59df5aecdc6d1dcced8402b39158472f))
* **bridge:** docs-check gets only files that still exist ([eb5c740](https://github.com/allye-app/allye-plugin/commit/eb5c74088b1cb4b949166805a3fb56a268edca3b))
* **bridge:** safer reports, survey and restarts of old missions ([a80df84](https://github.com/allye-app/allye-plugin/commit/a80df848586e67a8cf51c3a1f6d04f02ab09ea7d))


### Features

* **bridge:** one flow for every mode, with seven roles ([67b7250](https://github.com/allye-app/allye-plugin/commit/67b7250f0f30b38f05e99ba28c94b62836dc8728))


### BREAKING CHANGES

* **bridge:** the classic flow and the roles Armorer, Strategist, Dispatcher, Copilot, Medic and Optimizer are removed. `--flow classic` is refused, and `--flow lean` is no longer needed. A mission started with the classic flow can be finished with 2.18.0, or started again on the same branch. Bridge needs Node.js.

ALY-326

Co-authored-by: OpenBot <335604065+openbotgit[bot]@users.noreply.github.com>

# [2.18.0](https://github.com/allye-app/allye-plugin/compare/v2.17.1...v2.18.0) (2026-12-27)


### Bug Fixes

* **bridge:** a base review also carries the effort of the role ([9d2ca33](https://github.com/allye-app/allye-plugin/commit/9d2ca33305724d1b15fb4fe6c20cd887563ba119))
* **bridge:** a remapped alias is never passed, and an effort nobody applies is not shown ([d2e08c2](https://github.com/allye-app/allye-plugin/commit/d2e08c2f1608280785fae4663a2b29a3d8183463))
* **bridge:** base reviews and every classic mode follow the model rules ([8c324f5](https://github.com/allye-app/allye-plugin/commit/8c324f56ce5ce561371d1bca681c9cebd1942133))
* **bridge:** close the gaps the review found in the new lane rule ([fd4df6c](https://github.com/allye-app/allye-plugin/commit/fd4df6c4c03d983f070d7f61e78d728dd6ee53b2))
* **bridge:** corrections from the review of the flow changes ([9f41d54](https://github.com/allye-app/allye-plugin/commit/9f41d54a6a82e4a37a0b83a41f9656ed8af71610))
* **bridge:** corrections from the review of the whole lean change ([f722c24](https://github.com/allye-app/allye-plugin/commit/f722c24ae504a5d4e3e71a7bb45e35180f4f87aa))
* **bridge:** gaps in the check script and the comparison kit found by the final review ([5a3f1a1](https://github.com/allye-app/allye-plugin/commit/5a3f1a139046ff5e340fba90edfd38a6089eee28))
* **bridge:** ignored repositories that agents load, padded LFS pointers and PowerShell text ([ca23963](https://github.com/allye-app/allye-plugin/commit/ca23963b6326ba2f2779d0704a2055b936bff602))
* **bridge:** last corrections of the final review ([039005b](https://github.com/allye-app/allye-plugin/commit/039005bf60dddee08dceeaa128a995fc9b37cd4f))
* **bridge:** last corrections of the whole-change review ([348a22d](https://github.com/allye-app/allye-plugin/commit/348a22df9e2cf1c7ed881722bc6a4ce35fa07ec7))
* **bridge:** only compiled code in build output is exempt, stricter test names ([54eee0a](https://github.com/allye-app/allye-plugin/commit/54eee0ab8d1e3353f139e04c73c4ecb285bce210))
* **bridge:** patterns without quotes, block commands and ignored hook lists load a page too ([6b2a98d](https://github.com/allye-app/allye-plugin/commit/6b2a98d1c8bef9170f136b8d9df5431a5dcb08a7))
* **bridge:** product code in a skills module does not make build output an agent file ([41c4dc6](https://github.com/allye-app/allye-plugin/commit/41c4dc667d973da29a70852055ccadb2d9118d65))
* **bridge:** tests and documents about a protected topic are normal, build output is no agent file ([d07d678](https://github.com/allye-app/allye-plugin/commit/d07d678a744c5483b30a5546ec895d51b85e1043))
* **bridge:** the published OpenCode package holds the scripts and tables; clearer flow rules ([404eddb](https://github.com/allye-app/allye-plugin/commit/404eddb078a4025065cbbc3aa23d469609b569a7))


### Features

* **bridge:** a table and a resolver recommend one model per role ([9220778](https://github.com/allye-app/allye-plugin/commit/9220778cd102c335d62db047c627f4f2fb055cbd))
* **bridge:** check script that proves scope, tests and reviewed state ([9c73dba](https://github.com/allye-app/allye-plugin/commit/9c73dba7d59c7d00d7481e96b967f6a6054c2538))
* **bridge:** compute the risk lane from the real diff ([ae30ec7](https://github.com/allye-app/allye-plugin/commit/ae30ec7d086632dc78b506adfc8a75063d6c9688))
* **bridge:** kit that compares the classic and lean flows ([8103dd6](https://github.com/allye-app/allye-plugin/commit/8103dd60dc947adfb2ad1764a60409b0a7e95bd1))
* **bridge:** lean Coordinator flow, one build and one review of the whole change ([36e9966](https://github.com/allye-app/allye-plugin/commit/36e9966353829effefe0ff8b5d0b234b0a36d4ca))
* **bridge:** lean role files, packaging for every harness and Live proof ([44a170f](https://github.com/allye-app/allye-plugin/commit/44a170f5cd0db281c724d0d127a4f055ca03629c))
* **bridge:** model choices for all roles, per harness and kept on request ([8568bc2](https://github.com/allye-app/allye-plugin/commit/8568bc2905b22d0f300a36e578dacad78e9977a9))
* **bridge:** one full test run, fewer second looks and a calmer lane, from the first real feature ([9ab897e](https://github.com/allye-app/allye-plugin/commit/9ab897e7bb5766e0cabcdc9804c197bf7952ebe0))
* **bridge:** plan findings with exact text or guidance need no extra hand-off ([4a63e31](https://github.com/allye-app/allye-plugin/commit/4a63e31d9042f504bfa57970db70dc00d4e6d1c0))
* **bridge:** small findings are fixed before the full check, and the spec is created without a dispatch ([abc89b5](https://github.com/allye-app/allye-plugin/commit/abc89b5445862fb1752e7383b61b972473cb553b))
* **bridge:** space names for the lean roles ([5d235e5](https://github.com/allye-app/allye-plugin/commit/5d235e5efb3927849b7f2079bffe71109ee4bd24))
* **bridge:** the check script writes review packets and runs independent commands side by side ([0883f16](https://github.com/allye-app/allye-plugin/commit/0883f168a62d3d4b1367b49587a61a144972c98d))
* **bridge:** the classic flow shows the user the same names ([137486b](https://github.com/allye-app/allye-plugin/commit/137486b770a3d044f4dc5357a38af34eae7accba))
* **bridge:** the lean and classic flows use the resolved models ([29a6712](https://github.com/allye-app/allye-plugin/commit/29a6712f50f2664e3073789c3b0f60514a107802))
* **bridge:** the lean Reviewer checks every test and every untested branch ([8ed0f8b](https://github.com/allye-app/allye-plugin/commit/8ed0f8ba660d28b6c1bccf5b8a4af88e05da1bd8))

## [2.17.1](https://github.com/allye-app/allye-plugin/compare/v2.17.0...v2.17.1) (2026-11-04)


### Bug Fixes

* **hooks:** allow the api-zeta.allye.app HML origin and retire api.zeta.allye.app ([d90473b](https://github.com/allye-app/allye-plugin/commit/d90473b676196284ff972fa41fbfcea873f35283))

# [2.17.0](https://github.com/allye-app/allye-plugin/compare/v2.16.1...v2.17.0) (2026-11-03)


### Features

* **hooks:** apply the chosen Live permission option from held entries (ALY-290.2) ([b8a2458](https://github.com/allye-app/allye-plugin/commit/b8a2458efeb6bca18df9357298eeca98ff866f33))
* **hooks:** offer every terminal option on the Live permission open (ALY-290.1) ([f3dee09](https://github.com/allye-app/allye-plugin/commit/f3dee0909146569c992de036efbab12ecaef74c8))
* **hooks:** refuse allow_folder for root, home and their ancestors (ALY-290.5) ([59be5a9](https://github.com/allye-app/allye-plugin/commit/59be5a9c8990a51f3f7ece76a32925b8484acdbc))

## [2.16.1](https://github.com/allye-app/allye-plugin/compare/v2.16.0...v2.16.1) (2026-11-03)


### Bug Fixes

* **skills:** shorten bridge-pilot SKILL.md to the docs-gate limit ([c0fa8db](https://github.com/allye-app/allye-plugin/commit/c0fa8db08bd9c58bbf1606613a2b019f32328c52))

# [2.16.0](https://github.com/allye-app/allye-plugin/compare/v2.15.1...v2.16.0) (2026-10-31)


### Features

* **hooks:** constant Live words for git, gh pr, heavy lock and mission log (ALY-285.2) ([8a225ae](https://github.com/allye-app/allye-plugin/commit/8a225aedbc8364fe7aa1e0ae6a4b8247596d0aa7))
* **hooks:** Live words for Glob, Monitor, SendMessage, memory and task update (ALY-285.3) ([cbf2090](https://github.com/allye-app/allye-plugin/commit/cbf20901ef884ecc50eb42b03586b3a93f674004))
* **hooks:** mirror the Live phrase grammar in live-answer with a drift test (ALY-285.5) ([756d040](https://github.com/allye-app/allye-plugin/commit/756d04052a9746b9c4b2dac50caa6d560e1c0021))
* **hooks:** send the task key from a subagent's own task_start call (ALY-285.4) ([10be740](https://github.com/allye-app/allye-plugin/commit/10be740366aa2d0520f7e4c0c8939eb2c890f972))
* **hooks:** strict conservative Bash segment classifier for Live phrases (ALY-285.1) ([43793fc](https://github.com/allye-app/allye-plugin/commit/43793fc399117864837e114fc2c45b5ad58c4009))
* **skills:** extend the Bash description rule to the Mothership (ALY-285.6) ([231109d](https://github.com/allye-app/allye-plugin/commit/231109d6db328486304cae40c95838c29790221d))

## [2.15.1](https://github.com/allye-app/allye-plugin/compare/v2.15.0...v2.15.1) (2026-10-30)


### Bug Fixes

* **hooks:** send the task key of a short dispatch description to Live (ALY-281.2) ([301c0b0](https://github.com/allye-app/allye-plugin/commit/301c0b0af5d563d193b6795056e9275810f7382d))

# [2.15.0](https://github.com/allye-app/allye-plugin/compare/v2.14.0...v2.15.0) (2026-10-30)


### Bug Fixes

* **hooks:** tokenize a fixed args window in skillb instead of dropping long args (ALY-279.1) ([1695121](https://github.com/allye-app/allye-plugin/commit/1695121b4b9ecaeef3dc7ab76abaece5ebfeabc7))


### Features

* **hooks:** send role and mode from the mission log line when the stored bind has no mode (ALY-279.2) ([4572bc9](https://github.com/allye-app/allye-plugin/commit/4572bc91376846220eeaafa37ffa7eef70a0dc0c))

# [2.14.0](https://github.com/allye-app/allye-plugin/compare/v2.13.0...v2.14.0) (2026-10-30)


### Features

* **hooks:** add the blocking answer client skeleton (ALY-269.3) ([e4ec588](https://github.com/allye-app/allye-plugin/commit/e4ec5881ede96b636c8cdde58e34a2820db11d8c))
* **hooks:** answer AskUserQuestion from Allye through the PermissionRequest hook (ALY-269.4) ([b393075](https://github.com/allye-app/allye-plugin/commit/b393075dcd706aeffa361b8bd97cd01d92fb09d8))
* **hooks:** answer permissions from Allye with a fail-closed risk class (ALY-269.5, ALY-269.11) ([889d89e](https://github.com/allye-app/allye-plugin/commit/889d89ee0ed9a2c84d3c93d88086dca628004018)), closes [hi#risk](https://github.com/hi/issues/risk)
* **hooks:** register the blocking PermissionRequest answer hook (ALY-269.6) ([34a7f88](https://github.com/allye-app/allye-plugin/commit/34a7f880111bbff31835544257022f969247507d))
* **hooks:** send after on the answer request open (ALY-269.10) ([1a4ef41](https://github.com/allye-app/allye-plugin/commit/1a4ef4134cc26ff9da71bbeb9d52785d68bd7a20))
* **hooks:** send tu on tool events and cmd_end with h and seq (ALY-269.2) ([36aff06](https://github.com/allye-app/allye-plugin/commit/36aff063d7791a12127853c8b3f5bc24101266a5))

# [2.13.0](https://github.com/allye-app/allye-plugin/compare/v2.12.0...v2.13.0) (2026-10-30)


### Features

* **live:** classify tool calls into the D-08 phrase table with a shared name denylist (ALY-263.9) ([099ac65](https://github.com/allye-app/allye-plugin/commit/099ac655f1b78499f63b46c8a375dbcda43f4ea6))
* **live:** main-session phrases by the D-08 grammar, phrase-first spool eviction and a latency replay (ALY-263.13) ([d1d94c1](https://github.com/allye-app/allye-plugin/commit/d1d94c144c2b8bc864f0040a780874a23568b584))
* **live:** mark resumed agents and close a resumed segment from the transcript tail (ALY-263.11) ([46b5231](https://github.com/allye-app/allye-plugin/commit/46b5231bf417e0f26b6559e1f6530851fca32eaf))
* **live:** one sub_tool phrase per subagent tool with per-agent dedupe and texts-off purge (ALY-263.3) ([973b4ce](https://github.com/allye-app/allye-plugin/commit/973b4ce7e6895feab786002e36fe4292b5e6ae33))
* **live:** read the crew result from the subagent transcript with a safe open (ALY-263.1) ([35060f3](https://github.com/allye-app/allye-plugin/commit/35060f3bf2a0c23288b1fc3328e4f92d257d63b0))
* **live:** report spec_context, spec_get and launch keys as bind touches (ALY-263.5) ([da0878a](https://github.com/allye-app/allye-plugin/commit/da0878a9d27a06fce775fdc173e55b7291e41eb3))
* **live:** send phase and the ready/approved codes on sub_stop (ALY-263.12) ([c2dfe1f](https://github.com/allye-app/allye-plugin/commit/c2dfe1f2d3c34af491e54014299e20aa230574fc))
* **live:** send sub.task from the dispatch description at start and first tool (ALY-263.10) ([8e8b446](https://github.com/allye-app/allye-plugin/commit/8e8b446e4c92bab796812e682b8b8d857a8bcb32))
* **live:** send the dispatch description from the subagent metadata file on stop (ALY-263.4) ([d598d78](https://github.com/allye-app/allye-plugin/commit/d598d7891a274e6425e0b3849099d62485ce299a))
* **live:** send the mission-log PR number on the gates event (ALY-263.15) ([74c0051](https://github.com/allye-app/allye-plugin/commit/74c0051f3c1d9353ce1ed6c39e653d18fe19adf3))
* **live:** send the session label and working directory basename (ALY-263.6) ([c1de1f8](https://github.com/allye-app/allye-plugin/commit/c1de1f883edd7c5deac6b4d7ee8767880ff5d94f))


### Performance Improvements

* **live:** batch the per-session private-file checks and skip clock forks on the hot path (ALY-263.13) ([69a69dd](https://github.com/allye-app/allye-plugin/commit/69a69dd115c5f5079facaa9ee0656634b6846619))

# [2.12.0](https://github.com/allye-app/allye-plugin/compare/v2.11.0...v2.12.0) (2026-10-29)


### Features

* **live:** cache the acknowledged Detailed Live flag, strip texts at flush and update consent text (ALY-258.3) ([4a7744a](https://github.com/allye-app/allye-plugin/commit/4a7744a59c0abfc051d99cdcb4712478c52164fd))
* **live:** parse summary, attempt, next, gate, checks and severity counts into sub_stop (ALY-258.2) ([8a62ef6](https://github.com/allye-app/allye-plugin/commit/8a62ef69df083ec0e14e89bb05548da07c9421db))
* **live:** send dispatch description and task on sub_start with a 140-code-point cleaner (ALY-258.1) ([d65e897](https://github.com/allye-app/allye-plugin/commit/d65e897d9459831bb5d005bc0e4de3d65b6d8532))
* **skills:** crew reports carry summary, checks and severity_counts lines (ALY-258.4) ([7f028e5](https://github.com/allye-app/allye-plugin/commit/7f028e5db28ffe20a19f56969bd12788547a812a))

# [2.11.0](https://github.com/allye-app/allye-plugin/compare/v2.10.0...v2.11.0) (2026-10-25)


### Features

* **allye-pi:** ALY-51.4 notify in OMP when the allye MCP server is missing ([35235bf](https://github.com/allye-app/allye-plugin/commit/35235bf44c925626d8c7eb78324bc7480618ddc1))

# [2.10.0](https://github.com/allye-app/allye-plugin/compare/v2.9.0...v2.10.0) (2026-10-24)


### Bug Fixes

* **hooks:** keep allye-hooks.sh lock copies identical to the reporter's pid lock (ALY-217.1) ([4d18ff6](https://github.com/allye-app/allye-plugin/commit/4d18ff6781dcbf10e67e9b651858861fd3a8025f))
* **hooks:** synthesize sub_start for unseen subagents and never leave an ended state in the spool (ALY-217.7) ([4c9f80b](https://github.com/allye-app/allye-plugin/commit/4c9f80b0399ffdde6281ffbb1f71c69d2e2b83d5))


### Features

* **hooks:** bind a Live session through MCP only on task_start and task_submit (ALY-217.4) ([998850a](https://github.com/allye-app/allye-plugin/commit/998850a37c915be71eca76cc5329e161f2eb114a))
* **hooks:** end the session with end_process_gone when the owning process is gone (ALY-217.3) ([c25afe1](https://github.com/allye-app/allye-plugin/commit/c25afe11b7c91d35e2ffcc6e33ab6b0d662467af))
* **hooks:** flush Live tool events within 2 seconds through one delayed flush (ALY-217.1) ([3ace767](https://github.com/allye-app/allye-plugin/commit/3ace76748456bc82b165016a114910ffdf23e0cc))
* **hooks:** send a redacted 48-character activity phrase with Live tool events (ALY-217.6) ([33e51f5](https://github.com/allye-app/allye-plugin/commit/33e51f599e8329d6cf86fbdd2797803fc8d522bd))
* **hooks:** start one detached watcher per session under the owning Claude Code process (ALY-217.2) ([7faab89](https://github.com/allye-app/allye-plugin/commit/7faab89d6483b29f643f0380295064f92de7e8c0))

# [2.9.0](https://github.com/allye-app/allye-plugin/compare/v2.8.2...v2.9.0) (2026-10-23)


### Bug Fixes

* **hooks:** claim the lock by exclusive creation of DIR/t, mkdir alone is not exclusive on uutils coreutils (ALY-211) ([1a5089d](https://github.com/allye-app/allye-plugin/commit/1a5089d67c32b6e498f145a30e49d4204c02e30d))
* **hooks:** keep millisecond precision when date prints nanoseconds for %3N (ALY-211) ([d2cce0e](https://github.com/allye-app/allye-plugin/commit/d2cce0e07f9f82741f6faf1e4013128db239da67))


### Features

* **hooks:** add subagent outcome and mission gates with path safety (ALY-203.4) ([7423e5c](https://github.com/allye-app/allye-plugin/commit/7423e5c2f265ec162662e80ebc7ad63b249ad855))
* **hooks:** add the inert Live reporter skeleton, credential lib and fake ingest harness (ALY-203.1) ([39ee580](https://github.com/allye-app/allye-plugin/commit/39ee580590de63ba0736f229e21d219dc4b66ee8))
* **hooks:** add the live off, on and status toggle to the hooks command (ALY-203.8) ([5f3766e](https://github.com/allye-app/allye-plugin/commit/5f3766e0fc2d025d04ce4249e83d81840ac19007))
* **hooks:** add the session lock, spool cap and seq allocation (ALY-203.5) ([d2b8cab](https://github.com/allye-app/allye-plugin/commit/d2b8cab5b838905ca2c00afda60e60985518919b))
* **hooks:** back off on ingest failures, drop stale lines and flush at session end (ALY-203.7) ([12e96f9](https://github.com/allye-app/allye-plugin/commit/12e96f9b58389bd01445128da3688b44fec29dab))
* **hooks:** batch the spool and send it with the credential on stdin (ALY-203.6) ([c5f6e35](https://github.com/allye-app/allye-plugin/commit/c5f6e35f6bfd17bbd19db6b207d9f05f87ae557d))
* **hooks:** map confirmed Claude Code events to allowlisted spool lines (ALY-203.2) ([a660c3f](https://github.com/allye-app/allye-plugin/commit/a660c3f27e49263609b8bca46d6a8e6e8015c4cd))
* **hooks:** pair and unpair Claude Code through /allye:hooks (ALY-195.1) ([a056d9e](https://github.com/allye-app/allye-plugin/commit/a056d9eabadeb9c548332e0d99d2cb38fce234c8))
* **hooks:** print pinned preferences at session start (ALY-195.2) ([f00fb1e](https://github.com/allye-app/allye-plugin/commit/f00fb1e914b24ca3b95a63cfea91c7679dead9a6))
* **hooks:** reduce tool names and bind sessions to specs from four sources (ALY-203.3) ([9e64a61](https://github.com/allye-app/allye-plugin/commit/9e64a61acff90dc22826043d70b0673f2eaa4e00))
* **hooks:** register the asynchronous Live reporter hooks (ALY-203.9) ([b58c689](https://github.com/allye-app/allye-plugin/commit/b58c6892a42f14c6c3acae0785799796ef70307d))

## [2.8.2](https://github.com/allye-app/allye-plugin/compare/v2.8.1...v2.8.2) (2026-10-20)


### Bug Fixes

* **bootstrap:** drop user config from the default-team rule (ALY-169) ([2af0448](https://github.com/allye-app/allye-plugin/commit/2af0448e5211275868af890a31d64780a5d263a1))

## [2.8.1](https://github.com/allye-app/allye-plugin/compare/v2.8.0...v2.8.1) (2026-10-14)


### Bug Fixes

* **docs:** install and update guides install one pinned release and never clobber user config (ALY-85) ([#25](https://github.com/allye-app/allye-plugin/issues/25)) ([3e5f453](https://github.com/allye-app/allye-plugin/commit/3e5f4537a9b1c54c317be21170653aa8097f1aa9))

# [2.8.0](https://github.com/allye-app/allye-plugin/compare/v2.7.0...v2.8.0) (2026-10-14)


### Features

* **bootstrap:** drop the legacy docs tool from the default-team rule (ALY-65) ([#24](https://github.com/allye-app/allye-plugin/issues/24)) ([35e08d1](https://github.com/allye-app/allye-plugin/commit/35e08d1d9282cea22e3e82ff7329febe1536fbad))

# [2.7.0](https://github.com/allye-app/allye-plugin/compare/v2.6.0...v2.7.0) (2026-10-13)


### Features

* **bridge:** keep documentation current with a docs step and the Navigator (ALY-46) ([#23](https://github.com/allye-app/allye-plugin/issues/23)) ([ee12955](https://github.com/allye-app/allye-plugin/commit/ee12955e4d06a0cd66e30e466acb5887e1abfce1))

# [2.6.0](https://github.com/allye-app/allye-plugin/compare/v2.5.1...v2.6.0) (2026-10-10)


### Bug Fixes

* **installer:** validate the team id and refresh stale CLAUDE.md claims ([548620e](https://github.com/allye-app/allye-plugin/commit/548620e74def72e900de483bb001af36088c1c4b))
* **installer:** validate the team id only for API verbs and test the api_call guard ([28c791d](https://github.com/allye-app/allye-plugin/commit/28c791d462a3dd14c0540873c4c5828aa613a122))


### Features

* **installer:** add --reinstall with external backups, leftover detection and specific API errors ([e2090cd](https://github.com/allye-app/allye-plugin/commit/e2090cda79929611c41656fd4fdb832adeeb9097))
* **installer:** target OpenCode, Pi, OMP and normalised CODEX_HOME on contract 1.1.0 ([9139d77](https://github.com/allye-app/allye-plugin/commit/9139d77fbe3c588ac81e6e2fd3d4916de21ca96d))
* **opencode:** register the org allye-skills dir in the plugin ([63f3957](https://github.com/allye-app/allye-plugin/commit/63f39574d207ecb83b074822f514f7510d33bdcc))
* **pi:** drop startup and per-prompt memory preload from allye-pi ([a3b75d7](https://github.com/allye-app/allye-plugin/commit/a3b75d7f781a9195831e4efccaede4a95cf5588c))

## [2.5.1](https://github.com/allye-app/allye-plugin/compare/v2.5.0...v2.5.1) (2026-10-06)


### Bug Fixes

* **bridge:** block on missing dependencies in Pilot, Copilot, Strategist and Recon ([aedd093](https://github.com/allye-app/allye-plugin/commit/aedd09319e0fe9709e36e982b754f8fbb6bdfd76))
* **bridge:** gate dependency installs and toolchain switches in the Armorer ([9d8d70d](https://github.com/allye-app/allye-plugin/commit/9d8d70d2101d00d0d2b8ef292ee759ef7e00776f))
* **bridge:** require approval for dependency installs in the Mothership flow ([f948f4b](https://github.com/allye-app/allye-plugin/commit/f948f4baf6bc410fb93581fc4583051810a06859))

# [2.5.0](https://github.com/allye-app/allye-plugin/compare/v2.4.0...v2.5.0) (2026-10-06)


### Bug Fixes

* **bridge:** align delegation, crew, Medic and Shield with CI-only proof ([9efa4b9](https://github.com/allye-app/allye-plugin/commit/9efa4b9371cd502cedb394e93baec80611688986))


### Features

* **bridge:** integrate a moved base branch before the final gates ([a97eeab](https://github.com/allye-app/allye-plugin/commit/a97eeab094d6cb91739c4f17c105018cc221098c))
* **bridge:** keep CI-only slices in review and issue CI_PENDING ([8965c06](https://github.com/allye-app/allye-plugin/commit/8965c06f7d0e66d36bbe1bdd2a1805238427508e))
* **bridge:** let the Watcher approve with CI-only anchors as ciPending ([c489e62](https://github.com/allye-app/allye-plugin/commit/c489e6209733bf671817f295c1ea3a1d2fb467fe))
* **bridge:** mark CI-only verify commands and classify Copilot proof ([4c890ac](https://github.com/allye-app/allye-plugin/commit/4c890ace738e01bbac5b07e9882d8894cb1a2adc))
* **bridge:** propose the PR on CI_PENDING and complete CI-only tasks after green CI ([bd594b6](https://github.com/allye-app/allye-plugin/commit/bd594b634526b682e1f4abbe63471052ee3debab))

# [2.4.0](https://github.com/allye-app/allye-plugin/compare/v2.3.0...v2.4.0) (2026-10-05)


### Bug Fixes

* **bootstrap:** drop the query and fragment from the resolved remote ([3ae6fb5](https://github.com/allye-app/allye-plugin/commit/3ae6fb5a7b33c40a4114bd434ac6bc5848d6211a))
* **hooks:** strip remote userinfo before cutting the query and fragment ([8f5afad](https://github.com/allye-app/allye-plugin/commit/8f5afad985785e5083250cd8ad528a4cd18b46d8))
* **pi:** sanitize remotes like the hook and word unconfirmable app claims ([fc6957b](https://github.com/allye-app/allye-plugin/commit/fc6957b43be9f1b1b94faff8b9ccbff35bce8d1a))


### Features

* **bridge:** resolve the publish project via project_resolve and a verified link ([07ab22b](https://github.com/allye-app/allye-plugin/commit/07ab22ba0eb311fa78a96febba1827eac9c2f1fb))
* **bridge:** stop blocking on a missing team ([6bdd74c](https://github.com/allye-app/allye-plugin/commit/6bdd74c76b03f84e2081683fdabb28f1433ff97a))
* **hooks:** inject the repo-to-project block at session start ([31e6fc4](https://github.com/allye-app/allye-plugin/commit/31e6fc4da003bf7ecebc1847382f990d32f18d80))
* **pi:** resolve the repo project and drop the team gate ([dfc6902](https://github.com/allye-app/allye-plugin/commit/dfc69022d34103e70a6f4fa4bdf5ddcae3cf17e0))

# [2.3.0](https://github.com/allye-app/allye-plugin/compare/v2.2.0...v2.3.0) (2026-10-05)


### Features

* **bridge:** allow spec_validate as a read and call it in author self-checks ([f9e2841](https://github.com/allye-app/allye-plugin/commit/f9e28417310b201a0087a223324bc664c1a965ac))
* **bridge:** gate publish on specs.spec_validate for every confirmed spec ([3310e36](https://github.com/allye-app/allye-plugin/commit/3310e36d8b8ee22a05f145c71a5ca57ecb58d014))

# [2.2.0](https://github.com/allye-app/allye-plugin/compare/v2.1.1...v2.2.0) (2026-10-05)


### Features

* **bridge:** add the memory reference ([356d780](https://github.com/allye-app/allye-plugin/commit/356d78019f383d9d0bf474c75782275618562731))
* **bridge:** grant memory access to the Mothership and journal it ([e54d0d0](https://github.com/allye-app/allye-plugin/commit/e54d0d099277a5fdf7a87c10de55a88da9fc8bb0))
* **bridge:** report memory as an optional Armorer capability ([0128b53](https://github.com/allye-app/allye-plugin/commit/0128b53a044dcee80b69ed81aa9e2838b01079c3))
* **bridge:** wire memory read and save into the Mothership flow ([4133812](https://github.com/allye-app/allye-plugin/commit/413381257edd16f1624eb43ad406e741229959e1))

## [2.1.1](https://github.com/allye-app/allye-plugin/compare/v2.1.0...v2.1.1) (2026-10-04)


### Bug Fixes

* define spec anchors once and lint specs before publishing ([10da072](https://github.com/allye-app/allye-plugin/commit/10da072f11a022bd976d2599bf0da42fe7faf110))

# [2.1.0](https://github.com/allye-app/allye-plugin/compare/v2.0.0...v2.1.0) (2026-10-04)


### Features

* ship native Bridge crew subagents for Claude Code and OpenCode ([56b37d5](https://github.com/allye-app/allye-plugin/commit/56b37d5035244b90e40d3e72c9a6058f450b1492))

# [2.0.0](https://github.com/allye-app/allye-plugin/compare/v1.9.1...v2.0.0) (2026-10-04)


### Features

* Bridge rewrite is the new major line ([6ce79dd](https://github.com/allye-app/allye-plugin/commit/6ce79ddc82b750adb31588c6a9b4b0126291a65c)), closes [#2](https://github.com/allye-app/allye-plugin/issues/2)


### BREAKING CHANGES

* the legacy workflow skills, agents and Cursor/Gemini/Hermes support were removed and replaced by the Bridge skill set.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01HUgZTeBNyULPjFFbE9xywq

## [1.9.1](https://github.com/allye-app/allye-plugin/compare/v1.9.0...v1.9.1) (2026-10-04)


### Bug Fixes

* **marketplace:** install the plugin over HTTPS instead of SSH ([6c8c43c](https://github.com/allye-app/allye-plugin/commit/6c8c43c9b0cf5ded15f29a1a4f7d127f350ab728))

# [1.9.0](https://github.com/allye-app/allye-plugin/compare/v1.8.0...v1.9.0) (2026-10-04)


### Features

* **bridge:** add Architect spec-author skill and full spec template ([9b9f0e4](https://github.com/allye-app/allye-plugin/commit/9b9f0e4e74697b67b023b5f34b180e80b0abc059))
* **bridge:** add Armorer capability preflight skill ([43c5b77](https://github.com/allye-app/allye-plugin/commit/43c5b77d76b39a76ce4fe0fb3732737786f664ad))
* **bridge:** add Copilot, Medic, Optimizer, Shield and Watcher review skills ([87372fd](https://github.com/allye-app/allye-plugin/commit/87372fdace130a1c9a550536a7f88a069da0e491))
* **bridge:** add Dispatcher quick-spec and code-guide skill with minimal template ([8a6de31](https://github.com/allye-app/allye-plugin/commit/8a6de31996f7f4468b447b0f671cd3af8f5e4660))
* **bridge:** add Mothership orchestrator skill and references ([3a89e29](https://github.com/allye-app/allye-plugin/commit/3a89e290d23dbe7189760fe8aee59a95b51bedb2))
* **bridge:** add Pilot slice implementer skill with test-first references ([b459699](https://github.com/allye-app/allye-plugin/commit/b45969902a28c2309d1d8b279298be30fde7daf9))
* **bridge:** add Recon read-only investigation skill ([3624756](https://github.com/allye-app/allye-plugin/commit/3624756ec8c37954e16f02b56edca554a9a371ea))
* **bridge:** add Strategist planning and spec-challenge skill ([7302c52](https://github.com/allye-app/allye-plugin/commit/7302c524eaef2c53a40dddf4cff124085d81bcf0))
* **bridge:** let crew members use the Allye MCP within their roles; add publish step ([435ce25](https://github.com/allye-app/allye-plugin/commit/435ce250a6b429f712ecaed524e11167f1213e75))
* **bridge:** one spec per app linked by spec dependencies ([88c41bd](https://github.com/allye-app/allye-plugin/commit/88c41bd6b2252eeaf3621ba737b5f0ae56bd6c06))

# [1.8.0](https://github.com/allye-app/allye-plugin/compare/v1.7.1...v1.8.0) (2026-09-09)


### Features

* **oauth:** switch harnesses to native MCP OAuth ([e7eb030](https://github.com/allye-app/allye-plugin/commit/e7eb030d123e855690957534d25c2e166cdaadcc))

## [1.7.1](https://github.com/allye-app/allye-plugin/compare/v1.7.0...v1.7.1) (2026-08-14)


### Bug Fixes

* escape generated plugin prompt backticks ([61a0b9e](https://github.com/allye-app/allye-plugin/commit/61a0b9ee8457f7a86241e2f4e096f1809c0b3610))

# [1.7.0](https://github.com/allye-app/allye-plugin/compare/v1.6.2...v1.7.0) (2026-08-13)


### Features

* add adaptive Herdr execution lifecycle ([23f0c3d](https://github.com/allye-app/allye-plugin/commit/23f0c3da64f7982a023c7fd6d0b2ae7786c8b16a))

## [1.6.2](https://github.com/allye-app/allye-plugin/compare/v1.6.1...v1.6.2) (2026-08-13)


### Bug Fixes

* align external manifests with adaptive policy ([b360a31](https://github.com/allye-app/allye-plugin/commit/b360a31dfc4a8b05e152dbe512c97004e3853166))

## [1.6.1](https://github.com/allye-app/allye-plugin/compare/v1.6.0...v1.6.1) (2026-08-13)


### Bug Fixes

* harmonize adaptive guidance across runtimes ([06eef5e](https://github.com/allye-app/allye-plugin/commit/06eef5e094eda876abeeae9518fb42acca05cf5e))

# [1.6.0](https://github.com/allye-app/allye-plugin/compare/v1.5.1...v1.6.0) (2026-08-13)


### Features

* align Allye skills with adaptive toolkit ([1560ebc](https://github.com/allye-app/allye-plugin/commit/1560ebca06dab33915a3d19d3c5129f27218d3ea))

## [1.5.1](https://github.com/allye-app/allye-plugin/compare/v1.5.0...v1.5.1) (2026-08-12)


### Bug Fixes

* validate Pi lockfile in release workflow ([9abb057](https://github.com/allye-app/allye-plugin/commit/9abb057b22742003b77e559cec63a6cda3e6c1fa))

# [1.5.0](https://github.com/allye-app/allye-plugin/compare/v1.4.0...v1.5.0) (2026-08-12)


### Features

* publish Pi adapter as npm package ([130f95d](https://github.com/allye-app/allye-plugin/commit/130f95dcbc7585ec36fac3012251c82c9becf81a))

# [1.4.0](https://github.com/allye-app/allye-plugin/compare/v1.3.0...v1.4.0) (2026-08-12)


### Features

* add native Pi Allye adapter ([4e95d85](https://github.com/allye-app/allye-plugin/commit/4e95d8529a1bf8147c5fbd7a89bec9140b63fa06))

# [1.3.0](https://github.com/allye-app/allye-plugin/compare/v1.2.7...v1.3.0) (2026-07-26)


### Bug Fixes

* **install:** status and uninstall no longer require a terminal ([916fcb4](https://github.com/allye-app/allye-plugin/commit/916fcb46284798836a144db318c1c50604a7dd9a))
* memory_save never accepted work_item_id or sprint_id ([b89975f](https://github.com/allye-app/allye-plugin/commit/b89975f63f0422aa4a13183aae04257dbcd62c81))
* seed the two new skills and cite the current spec ([786a030](https://github.com/allye-app/allye-plugin/commit/786a0305d5694c0e983b8c2c26bcf219f0a2e555))
* two self-inconsistencies plan 06 left in neighbouring sections ([edfd501](https://github.com/allye-app/allye-plugin/commit/edfd5012855021454b1291df1a8af340e79f7b0f))
* **using-allye:** the /save protocol is four steps, not three ([3c71d23](https://github.com/allye-app/allye-plugin/commit/3c71d23af3377fd330fe38849b834fe44ea76d7c))


### Features

* **agents:** add the spec-axis reviewer ([c6a71a5](https://github.com/allye-app/allye-plugin/commit/c6a71a5314942b0543dbd33c300b075589163cc8))
* **agents:** add the standards-axis reviewer ([a84dfcd](https://github.com/allye-app/allye-plugin/commit/a84dfcde508ed9bcf73034ce9555ad30e1a4c1c7))
* **delivery:** a parked story is waiting, not incomplete ([3fff977](https://github.com/allye-app/allye-plugin/commit/3fff977bacdff522946a5b96d51b68e6b5277b11))
* **delivery:** ask where the code went ([0e5ceb4](https://github.com/allye-app/allye-plugin/commit/0e5ceb4500e1b150a5c7d631189869ded52f0953))
* **execution:** plan the implementation before writing any code ([8c28b9e](https://github.com/allye-app/allye-plugin/commit/8c28b9eea5c79bcc2dea7344140635dc1fdfcb34))
* **execution:** run the task and story verification loops ([0bc1570](https://github.com/allye-app/allye-plugin/commit/0bc15703bf0fb83a26b6efdeabdd731e15f735b6))
* **execution:** say who lands the branch ([5a36ea0](https://github.com/allye-app/allye-plugin/commit/5a36ea015f7bdb9ae072dd777052cab73e61ea25))
* **executor:** plan and validate before writing, and report the gap ([07c5366](https://github.com/allye-app/allye-plugin/commit/07c53663a185c1c1c74cc503a6303c30b4560baf))
* **executor:** run the verification loops and report literal output ([79747cf](https://github.com/allye-app/allye-plugin/commit/79747cf0dd68d9cb7cba0c6d5bdc5a9e12239a57))
* **handover-protocol:** durability rule and the dispatch label ([7772357](https://github.com/allye-app/allye-plugin/commit/7772357b40202b5154b00676dd1ba18ade34b9fa))
* **handover-protocol:** reference constraints, and three reporting rules ([bfd30dd](https://github.com/allye-app/allye-plugin/commit/bfd30dd492c31bbf0c56c3557775af6b3c391b86))
* **hooks:** detect an agent runtime at session start ([a72fa8f](https://github.com/allye-app/allye-plugin/commit/a72fa8fe0dbd105959cb46fefd4fed395e5be6ee))
* **install:** describe every supported agent as data ([83384e3](https://github.com/allye-app/allye-plugin/commit/83384e329c507d9848378da73c26a09534b8e22c))
* **install:** support Hermes Agent as the sixth agent ([96ce710](https://github.com/allye-app/allye-plugin/commit/96ce710ed882cc338861cc93abee1be8d603b9c4))
* **install:** three verbs over the adapter table ([5a20394](https://github.com/allye-app/allye-plugin/commit/5a20394e41c223bdd4e6bdda105260e910283e62))
* **install:** turn off Hermes's competing memory and kanban ([644af13](https://github.com/allye-app/allye-plugin/commit/644af136e29b7e7d65ec405bed020035fa219c8f))
* **install:** write skills to disk for agents that read them there ([b21218e](https://github.com/allye-app/allye-plugin/commit/b21218e4ea56405fc16ce88aada7e05372b534cd))
* **memory-protocol:** promote surviving todos, do not mirror them ([8c8f02d](https://github.com/allye-app/allye-plugin/commit/8c8f02d5fa37533f6b55adb5aae382caf763643b))
* **orchestrator:** dispatch both review axes and combine verdicts ([260fee5](https://github.com/allye-app/allye-plugin/commit/260fee5e0544f6a44cd92c79bbb3f5b954de6594))
* **orchestrator:** dispatch through a runtime and own worktrees ([5d185da](https://github.com/allye-app/allye-plugin/commit/5d185daeaae346c6416c7f9ca9df74d5a055a40c))
* **orchestrator:** walk the team's pipeline instead of assuming one ([4d480bf](https://github.com/allye-app/allye-plugin/commit/4d480bfbe6ef84e15e869530055b71f895a70a7a))
* register branch-landing in the seed, the bootstrap and the counts ([76dcc22](https://github.com/allye-app/allye-plugin/commit/76dcc224bdba2f629a8a3d12f073d6733f9830a5))
* **setup:** create the delivery configuration Core Document ([853e6f7](https://github.com/allye-app/allye-plugin/commit/853e6f7a812ad3876deeeddb2947893ec37f7748))
* **setup:** record who satisfies each post-review pipeline stage ([34f2374](https://github.com/allye-app/allye-plugin/commit/34f2374ab4d72853253e8f28c054d2b74c69eb75))
* **skills:** add branch-landing ([57106ba](https://github.com/allye-app/allye-plugin/commit/57106ba94ab516b234cd79a77cbd83ce8b87df26))
* **skills:** add the agent-runtime contract and Herdr reference ([0dddec0](https://github.com/allye-app/allye-plugin/commit/0dddec0b54a17d6a98af85ec0f6c95d2b9a5cd88))
* **skills:** add the verification-loop skill ([5ba73a7](https://github.com/allye-app/allye-plugin/commit/5ba73a76d23dc442e8c129ffa72f8c01b32dc641))
* **technical-planning:** Interfaces block and a no-placeholders gate ([cb8d0c0](https://github.com/allye-app/allye-plugin/commit/cb8d0c0265ed6715716e26a196c5032a3e47a72d))
* **technical-planning:** require a verification command per task ([55931ef](https://github.com/allye-app/allye-plugin/commit/55931ef242ffd369471bf65da11d2706b4f343e2))
* **using-allye:** surface the runtime and the two on-demand skills ([815200f](https://github.com/allye-app/allye-plugin/commit/815200f2e65d594112b283b8c1c24c0bfe5e1fb8))

## [1.2.7](https://github.com/allye-app/allye-plugin/compare/v1.2.6...v1.2.7) (2026-07-23)


### Bug Fixes

* work_update accepts work_status/due_date/tags, not parent_key (TEMA-2132) ([4e8f8ac](https://github.com/allye-app/allye-plugin/commit/4e8f8ac2d9d6016465b7ff06bf29be679afde5ef))

## [1.2.6](https://github.com/allye-app/allye-plugin/compare/v1.2.5...v1.2.6) (2026-07-14)


### Bug Fixes

* orchestrator reads the full work-item subtree, not just the handover's listed keys ([6cc31e7](https://github.com/allye-app/allye-plugin/commit/6cc31e76dfc634b20193359ca49d762680b34464))

## [1.2.5](https://github.com/allye-app/allye-plugin/compare/v1.2.4...v1.2.5) (2026-07-13)


### Bug Fixes

* execution version/category, HARD-GATE wording tension, Step 9 task sourcing ([3e4b771](https://github.com/allye-app/allye-plugin/commit/3e4b7718b8bf7cc3f77b0030505669ec17a76365))
* install.sh hook clobbering, OpenCode package polish ([509d8a7](https://github.com/allye-app/allye-plugin/commit/509d8a715ab5981fec00c74101b2a88778bef9f0))
* orchestrator warn-tier branch, correction-round persistence, OpenCode leak in handover-protocol ([36f7f5e](https://github.com/allye-app/allye-plugin/commit/36f7f5efcc53c7ab179dd0fd614067927c475c63))
* remove hardcoded Co-Authored-By trailer from release.sh ([a0223b6](https://github.com/allye-app/allye-plugin/commit/a0223b63630598782ed640312ceba2c51ec328a5))

## [1.2.4](https://github.com/allye-app/allye-plugin/compare/v1.2.3...v1.2.4) (2026-07-13)


### Bug Fixes

* distinguish confirmed status categories from team-configurable status names ([1b600d1](https://github.com/allye-app/allye-plugin/commit/1b600d120b9f052765c7ccb0ffcda18040322e85))
* pass active team to Reviewer's dispatch prompt ([862a247](https://github.com/allye-app/allye-plugin/commit/862a2477972f35e344789921b8484fdfd3a33073))
* product-planning/technical-planning work_items calls against the real source ([0cf6766](https://github.com/allye-app/allye-plugin/commit/0cf6766150de7eba89c37f33f0267c3d30f753f9))
* remove fabricated Entity Linking feature, stale memory claims ([b50ba68](https://github.com/allye-app/allye-plugin/commit/b50ba686be019754f5db99c4e63b87efed787b2a))
* skill_list only returns metadata, add the missing skill_get follow-up ([4b4c45d](https://github.com/allye-app/allye-plugin/commit/4b4c45d08e4cb921c518d1a2da41da50fffb9825))
* tools-quickref field names and parameters against the real allye-mcp source ([5a4a34f](https://github.com/allye-app/allye-plugin/commit/5a4a34f298719fc16438fcb1fa7965038c70c6e9))
* work_get(key:) should be work_get(work_key:) ([42e4267](https://github.com/allye-app/allye-plugin/commit/42e42672017565b9c42bd32627136723390f7a98))

## [1.2.3](https://github.com/allye-app/allye-plugin/compare/v1.2.2...v1.2.3) (2026-07-13)


### Bug Fixes

* cross-platform parity — stale counts, missing slug notes, non-portable handovers ([ade8bd0](https://github.com/allye-app/allye-plugin/commit/ade8bd0796b526a2c00cb1980a3c54ebaf10a3ad))
* filter Claude-Code-only automatic-Executor text out of the OpenCode-generated prompt ([394dc20](https://github.com/allye-app/allye-plugin/commit/394dc205f239a517836bea92e0245fa98aa833fe))
* install.sh was entirely PAT-based against the deprecated /jsonrpc endpoint ([11237fe](https://github.com/allye-app/allye-plugin/commit/11237fe3ff07a6f0f33073234866c2af184924ea))
* memory_save vocabulary mismatch, stale save protocol, broken tool calls ([66340f6](https://github.com/allye-app/allye-plugin/commit/66340f6c58c1a6e9093c0a4cb8cbcde972a3bc39))
* rewrite reviewer agent to match the non-interactive dispatch contract ([662e6b6](https://github.com/allye-app/allye-plugin/commit/662e6b652260e4be859993cf73aadfa59d6d5c01))
* story-execution handover self-contradicted on scope, Discovery Doc reference was silently dropped ([c853f78](https://github.com/allye-app/allye-plugin/commit/c853f782f420e3f33b6737604f2daf81cdd2991c))
* task done-status flow and correction-round rule were internally contradictory ([8dc5c09](https://github.com/allye-app/allye-plugin/commit/8dc5c0936940be51fbbc923b5e38dfd475c019a9))

## [1.2.2](https://github.com/allye-app/allye-plugin/compare/v1.2.1...v1.2.2) (2026-07-13)


### Bug Fixes

* move AskUserQuestion preference into using-allye as a global rule ([487221c](https://github.com/allye-app/allye-plugin/commit/487221c4fd32385fcf7f6d6b39898658ad94bccd))

## [1.2.1](https://github.com/allye-app/allye-plugin/compare/v1.2.0...v1.2.1) (2026-07-13)


### Bug Fixes

* restore language-detection instruction, missing from Claude Code and 3 other platforms ([b31dc82](https://github.com/allye-app/allye-plugin/commit/b31dc829af4143495a7e730515f0f2fc2e94f15f))

# [1.2.0](https://github.com/allye-app/allye-plugin/compare/v1.1.1...v1.2.0) (2026-07-13)


### Features

* **sandbox:** prefer AskUserQuestion tool for enumerable forks ([a9b5c9d](https://github.com/allye-app/allye-plugin/commit/a9b5c9d9830738f1277d4ebba11bae229787c8b0))

## [1.1.1](https://github.com/allye-app/allye-plugin/compare/v1.1.0...v1.1.1) (2026-07-13)


### Bug Fixes

* OAuth 2.1 is the auth mechanism on every platform, not just Claude Code ([423cb49](https://github.com/allye-app/allye-plugin/commit/423cb49f375a6f2ad4d04525d91ac0d092eaf5a0))

# [1.1.0](https://github.com/allye-app/allye-plugin/compare/v1.0.3...v1.1.0) (2026-07-13)


### Bug Fixes

* correct /allye-setup slash command to /allye:setup after skill rename ([ed1e543](https://github.com/allye-app/allye-plugin/commit/ed1e5433fbd39edce6014190893faf2fe2fc00b5))
* correct tools-quickref against the real allye-mcp source, add gotchas section ([c7f8053](https://github.com/allye-app/allye-plugin/commit/c7f8053181320db53114ad06533be959e6820ac7))
* remove dead bootstrap fallback, sync session-start hook copies ([a2f98e5](https://github.com/allye-app/allye-plugin/commit/a2f98e588c3540abba435f209f89ff5f05acf838))
* repoint allye-opencode generate-prompts.ts at renamed skill dirs ([a860067](https://github.com/allye-app/allye-plugin/commit/a8600678a22d016b74ec76f88c99dfa9167c91e9))
* repoint seed-skills.json source_file paths to renamed dirs, fix tools-quickref path bug ([eb80cef](https://github.com/allye-app/allye-plugin/commit/eb80cef136b1c305421658615a01726aa3b5634b))
* resolve handover skill-slug mismatch, bring README up to date with guided workflow ([599f80f](https://github.com/allye-app/allye-plugin/commit/599f80fc9c756261821d9b2fcf963753a43c5ab9))


### Features

* add automatic Executor mode to Orchestrator ([b3c35fd](https://github.com/allye-app/allye-plugin/commit/b3c35fdc2f4b6c1a4a0c7386f40422b199dfbcf4))
* add code-analyzer research subagent ([2cf2024](https://github.com/allye-app/allye-plugin/commit/2cf2024d44c105c35d98ac8cd103bc7cbe50b813))
* add correction handover template ([a33afa4](https://github.com/allye-app/allye-plugin/commit/a33afa4c528dc16efd2796d31e945d393bcd046b))
* add deep-search research subagent ([d51c1d9](https://github.com/allye-app/allye-plugin/commit/d51c1d9a01d0a970d5fb797bdb6b62cb43e14475))
* add discovery-to-planning handover template ([48954b1](https://github.com/allye-app/allye-plugin/commit/48954b1e5d3c0df7f5def774457a44d2b9afd44b))
* add execution-report handover template ([0f706c0](https://github.com/allye-app/allye-plugin/commit/0f706c021238fd6b9a13a713b0f4778d63c115c1))
* add handoff sections to Build, Review, Deliver OpenCode agents ([1bd8fde](https://github.com/allye-app/allye-plugin/commit/1bd8fde2d09ae698c9cff2e58b40812afab9ebdc))
* add handover auto-detection step to using-allye bootstrap ([aa8fbe5](https://github.com/allye-app/allye-plugin/commit/aa8fbe5b57786bce34a204c0642fa7265c86557a))
* add handover-protocol skill (marker spec + 6-type catalog) ([e83bdcf](https://github.com/allye-app/allye-plugin/commit/e83bdcfab0ef391654b6063eb360256320211fad))
* add handover-protocol, sandbox, orchestrator to OpenCode's skill sources ([69de01a](https://github.com/allye-app/allye-plugin/commit/69de01a2b3f604bbb0e73f448c67ea53edf7fb11))
* add Orchestrator role to OpenCode agent picker ([e083480](https://github.com/allye-app/allye-plugin/commit/e0834806856f733e9731e9304ad7154d980cd185))
* add orchestrator skill (assignee, dispatch loop, correction escalation, cascade) ([31c46d5](https://github.com/allye-app/allye-plugin/commit/31c46d51c093037e2939ebbcd9e4080d909b79e1))
* add sandbox skill (ask-don't-decide discipline, research dispatch, Discovery Doc) ([c003a2e](https://github.com/allye-app/allye-plugin/commit/c003a2e516fc519b9291c385d8a926335091042f))
* add technical-to-orchestration handover template ([fc57191](https://github.com/allye-app/allye-plugin/commit/fc5719194d2dc63f3616eb1b8c81f096c071e726))
* generalize allye-plan.ts handoff onto the shared marker format, target Orchestrator ([eef3d98](https://github.com/allye-app/allye-plugin/commit/eef3d98d7b500720df724b45d5383fbbbae911c0))
* register handover-protocol skill for backend seeding ([fe4a9e3](https://github.com/allye-app/allye-plugin/commit/fe4a9e3a1b0f9cd8f32ea243e61f7c49ff193e95))
* register orchestrator skill for backend seeding ([16b9832](https://github.com/allye-app/allye-plugin/commit/16b9832a4bf175d29721155fd79570f9034bbc8a))
* register sandbox skill for backend seeding ([14846c1](https://github.com/allye-app/allye-plugin/commit/14846c1a769a5a162f934a836eb966c3cdfb0a6a))
* route Orchestrator in using-allye's phase detection ([e55f6ec](https://github.com/allye-app/allye-plugin/commit/e55f6ec5d1b412e157880d3e5591098d56716a2f))
* route Sandbox in using-allye's phase detection ([123fae6](https://github.com/allye-app/allye-plugin/commit/123fae626192d5aa392aec8bfefd1d45b19aec69))
* route Sandbox/Orchestrator and handover detection in single-agent manifests ([908ae22](https://github.com/allye-app/allye-plugin/commit/908ae2206d79b5cac7a759878f45115fe0d14ef1))
* wire execution into handover catalog, scope to single story, strengthen ask-don't-assume and verification-before-completion ([e24d571](https://github.com/allye-app/allye-plugin/commit/e24d571df044bd21a70a719cf8439edb23c5907d))
* wire product-planning into handover catalog, add squares vocabulary and story-quality guidance ([95f4eea](https://github.com/allye-app/allye-plugin/commit/95f4eea0fca29366e5ad3e739877acd7e73c4056))
* wire technical-planning into handover catalog and orchestrator, add mandatory architecture gray area and task right-sizing ([fddc9ba](https://github.com/allye-app/allye-plugin/commit/fddc9ba0faa7ff63237c193e222ad68c8cf8312c))

## [1.0.3](https://github.com/allye-app/allye-plugin/compare/v1.0.2...v1.0.3) (2026-06-15)


### Bug Fixes

* update devshire URLs to allye.app domain ([6f5da20](https://github.com/allye-app/allye-plugin/commit/6f5da20096310db310633fd5248747e3b5eea71d))

## [1.0.2](https://github.com/allye-app/allye-plugin/compare/v1.0.1...v1.0.2) (2026-06-15)


### Bug Fixes

* correct MCP server host to mcp.allye.app ([f84891d](https://github.com/allye-app/allye-plugin/commit/f84891df39468a55466b19031b4895063a637b5a))

## [1.0.1](https://github.com/allye-app/allye-plugin/compare/v1.0.0...v1.0.1) (2026-06-15)


### Bug Fixes

* complete fenix→allye rebrand of agent files and bootstrap skill ([6e321d5](https://github.com/allye-app/allye-plugin/commit/6e321d5d26067c65dfc4dab5ab58f02d03340d12))

# 1.0.0 (2026-06-15)


### Bug Fixes

* add hard boundary preventing Fenix Plan from implementing ([8d0c196](https://github.com/allye-app/allye-plugin/commit/8d0c1963afef6f843f8f95a8498725028e7d9ed5))
* add MCP reconnect step to fenix-setup ([31048d9](https://github.com/allye-app/allye-plugin/commit/31048d9c31249a9a788749d4673114c84db08309))
* add update instructions inline with each installation step ([002816f](https://github.com/allye-app/allye-plugin/commit/002816faad17a0277d1b08751faa3213c649fde0))
* correct .mcp.json description in README ([61c8cb9](https://github.com/allye-app/allye-plugin/commit/61c8cb9fd346876ba2ee2fc385cb4ab92ed73bd4))
* correct OpenCode update instructions ([37767f4](https://github.com/allye-app/allye-plugin/commit/37767f42ae32e8b8adb3407d8f010fcd031281c2))
* correct repo URLs and sync version to 1.17.2 ([e35c226](https://github.com/allye-app/allye-plugin/commit/e35c226294a6705b16961697516a2f2644b80c70))
* **hook:** update session-start.sh to support OAuth mode (was editing wrong file) ([f2c7ad9](https://github.com/allye-app/allye-plugin/commit/f2c7ad98411528fb392065d775b5e025203956c0))
* migrate all platform install/update docs from PAT to OAuth ([2c50abb](https://github.com/allye-app/allye-plugin/commit/2c50abbb1f5372c590b024a77087116725f866c2))
* **opencode:** update install guide and config to use OAuth instead of PAT ([d91ae03](https://github.com/allye-app/allye-plugin/commit/d91ae0364cd92e4fb44ee73ed0b06be5d152acbc))
* remove .mcp.json from plugin, setup configures MCP for all scopes ([6fb8fd0](https://github.com/allye-app/allye-plugin/commit/6fb8fd083815c4839e824fb5e929b0f9426957f8)), closes [#9427](https://github.com/allye-app/allye-plugin/issues/9427)
* remove seed step from install guides ([6140c34](https://github.com/allye-app/allye-plugin/commit/6140c3477f59f9dfa1d8be3a0a0dca8f2bb65de5))
* retrigger CI for npm publish with updated token ([3a65e1a](https://github.com/allye-app/allye-plugin/commit/3a65e1a30f4bde4e9337d97a95a5b938b8094dc9))
* setup now creates project-level .mcp.json for reliable env var resolution ([fe9d5d5](https://github.com/allye-app/allye-plugin/commit/fe9d5d5e529f50eb22129e7764b0995292093475)), closes [#9427](https://github.com/allye-app/allye-plugin/issues/9427)
* setup uses claude mcp add for local scope, direct config for global ([a587eaf](https://github.com/allye-app/allye-plugin/commit/a587eaf66c327f4a75089b52826f4ba44ac1d8d3)), closes [#9427](https://github.com/allye-app/allye-plugin/issues/9427)
* **setup:** make OAuth the assertive default — do not ask for PAT unless user requests it ([9953384](https://github.com/allye-app/allye-plugin/commit/995338442ec3ee51f2ba05bf416459c4c0a63384))
* trigger CI for initial npm publish ([fa74904](https://github.com/allye-app/allye-plugin/commit/fa7490492032423f677a92d8f962443e9f14c0a1))
* update Fenix account URL to app.fenix.devshire.app ([fa0d671](https://github.com/allye-app/allye-plugin/commit/fa0d671bec36a4b7553dc1450d001baef3612acb))
* update setup skill to document fnx_ token prefix ([3632013](https://github.com/allye-app/allye-plugin/commit/3632013a35d675df4b06ba17ba6403032abbef63))


### Features

* add agent-assisted update guides for all platforms ([ebad2f2](https://github.com/allye-app/allye-plugin/commit/ebad2f2d31d876b0bde77c7bf222012fe849db64))
* add fenix-opencode multi-agent plugin and Claude Code subagents ([c3c764c](https://github.com/allye-app/allye-plugin/commit/c3c764c6eb6fb4009c4e82b381746f38d8e4b581))
* add planning best practices from real usage feedback ([c923282](https://github.com/allye-app/allye-plugin/commit/c92328230ef93322e191489ed49f27d6ba08cd1c))
* add project-aware skill discovery and language detection to all agents ([a7528ac](https://github.com/allye-app/allye-plugin/commit/a7528ac8c2fa5246ca8b6a486f0d891791dc5fc7))
* add semantic-release for automated versioning ([54f766c](https://github.com/allye-app/allye-plugin/commit/54f766ca5c53cb52b0ef703f34c5bbe2a9685831))
* add structured handoff flow from Plan to Build agent ([9df37a9](https://github.com/allye-app/allye-plugin/commit/9df37a96ef4e65157d8c41ffd4c813e29d5a20ea))
* auto-detect plugin scope in fenix-setup for multi-tenant support ([f99f226](https://github.com/allye-app/allye-plugin/commit/f99f226e5cb86649a0956213e49b27c9208b3629))
* auto-generate tenant slug for multi-account OAuth isolation ([89599c2](https://github.com/allye-app/allye-plugin/commit/89599c2de9fdadaac79a2b900a2839ea72b74898))
* auto-inject user context via system prompt transform ([8882db2](https://github.com/allye-app/allye-plugin/commit/8882db2a23b198e00768b524f28c25ffe9d42a73))
* auto-publish fenix-opencode to npm on release ([933582b](https://github.com/allye-app/allye-plugin/commit/933582bf38e7fefbdb508985178b851cb8d4e6bd))
* improve session hook and bootstrap flow ([86ed910](https://github.com/allye-app/allye-plugin/commit/86ed910d238cbb0755cbc65d195daf30c1fb15ad))
* **oauth:** OAuth for ALL platforms — zero PAT ([c3b70bc](https://github.com/allye-app/allye-plugin/commit/c3b70bcbc69215f7baa773c64ef61f9069d9e7a8))
* **oauth:** update plugin for OAuth 2.1 authentication (TEMA-1234) ([3eb3330](https://github.com/allye-app/allye-plugin/commit/3eb3330dee5d1b930422a7e64ef70dea1afbb494))
* **opencode:** configure static OAuth client_id in manifest ([b22cf49](https://github.com/allye-app/allye-plugin/commit/b22cf4945dee2378757a752575687de9b9b61627))
* **opencode:** switch to OAuth — remove static auth headers ([c86a12e](https://github.com/allye-app/allye-plugin/commit/c86a12eb9ca85012397860e9fe99878c3915f8c3))
* rewrite README with user-focused documentation ([db71e49](https://github.com/allye-app/allye-plugin/commit/db71e494281aa40f64b38fe018479dd095997b0b))
* support multi-team skill seeding in install guides ([c1d3c26](https://github.com/allye-app/allye-plugin/commit/c1d3c26bdc7a3215339e0df4f666ecdbb9e9e2b2))
* update install flow and docs for multi-agent system ([fbfef94](https://github.com/allye-app/allye-plugin/commit/fbfef9449e97b952e5bd53eb54ad9b399b572543))
* update README with updating guide, skill discovery, and language support ([fe10e39](https://github.com/allye-app/allye-plugin/commit/fe10e395fce59651dafa2eb028163b1eadd9148a))

# Changelog
