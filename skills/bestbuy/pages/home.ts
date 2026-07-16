import { SkillPage, type ScreenLike, type Skill, type SkillPageOptions } from '@mywright/skills';

const skill = {
  "app": "com.bestbuy.android",
  "page": "home",
  "version": 1,
  "signature": {
    "anyOf": [
      {
        "kind": "testId",
        "value": "UnifiedHeader-SearchField-TestID"
      },
      {
        "kind": "testId",
        "value": "story-boundary"
      }
    ]
  },
  "elements": {
    "searchEntry": {
      "chain": [
        {
          "kind": "testId",
          "value": "UnifiedHeader-SearchField-TestID"
        },
        {
          "kind": "placeholder",
          "value": "Search Best Buy"
        }
      ],
      "stability": 1,
      "lastSeen": "2026-07-15"
    },
    "heroBanner": {
      "chain": [
        {
          "kind": "testId",
          "value": "Generic-Custom-AdBanner-Component-TestID"
        }
      ],
      "collection": true,
      "stability": 0.9,
      "lastSeen": "2026-07-15"
    },
    "sponsoredCarousel": {
      "chain": [
        {
          "kind": "testId",
          "value": "Sponsored-Layout-Container-TestID"
        }
      ],
      "collection": true,
      "stability": 0.9,
      "lastSeen": "2026-07-15"
    },
    "sponsoredBadge": {
      "chain": [
        {
          "kind": "testId",
          "value": "sponsored-label-TestID"
        },
        {
          "kind": "text",
          "value": "(?i)\\bsponsored\\b",
          "regex": true
        }
      ],
      "collection": true,
      "stability": 0.9,
      "lastSeen": "2026-07-15"
    },
    "homeTab": {
      "chain": [
        {
          "kind": "testId",
          "value": "bottomTabItem-Home"
        }
      ],
      "stability": 1,
      "lastSeen": "2026-07-15"
    },
    "shopTab": {
      "chain": [
        {
          "kind": "testId",
          "value": "bottomTabItem-Products"
        }
      ],
      "stability": 1,
      "lastSeen": "2026-07-15"
    },
    "discoverTab": {
      "chain": [
        {
          "kind": "testId",
          "value": "bottomTabItem-DiscoverTab"
        }
      ],
      "stability": 1,
      "lastSeen": "2026-07-15"
    },
    "walletTab": {
      "chain": [
        {
          "kind": "testId",
          "value": "bottomTabItem-Wallet"
        }
      ],
      "stability": 1,
      "lastSeen": "2026-07-15"
    },
    "accountTab": {
      "chain": [
        {
          "kind": "testId",
          "value": "bottomTabItem-Account"
        }
      ],
      "stability": 1,
      "lastSeen": "2026-07-15"
    },
    "giftingTab": {
      "chain": [
        {
          "kind": "testId",
          "value": "bottomTabItem-Gifting"
        }
      ],
      "stability": 1,
      "lastSeen": "2026-07-15"
    }
  },
  "actions": {
    "openSearch": {
      "steps": [
        {
          "tap": "searchEntry"
        }
      ],
      "transitionsTo": "search"
    },
    "openTab": {
      "params": [
        "name"
      ],
      "steps": [
        {
          "tap": {
            "kind": "testId",
            "value": "bottomTabItem-${name}"
          }
        }
      ]
    }
  },
  "provenance": {
    "recordings": [
      "bestbuy-home-20260716000647578",
      "home-placement-topology-v1.synthetic"
    ],
    "visits": 1
  }
} satisfies Skill;

export class HomePage extends SkillPage {
  static readonly skill = skill;

  constructor(screen: ScreenLike, options?: SkillPageOptions) {
    super(screen, HomePage.skill, options);
  }

  get searchEntry() {
    return this.element('searchEntry');
  }

  get heroBanners() {
    return this.collection('heroBanner');
  }

  get sponsoredCarousels() {
    return this.collection('sponsoredCarousel');
  }

  get sponsoredBadges() {
    return this.collection('sponsoredBadge');
  }

  get homeTab() {
    return this.element('homeTab');
  }

  get shopTab() {
    return this.element('shopTab');
  }

  get discoverTab() {
    return this.element('discoverTab');
  }

  get walletTab() {
    return this.element('walletTab');
  }

  get accountTab() {
    return this.element('accountTab');
  }

  get giftingTab() {
    return this.element('giftingTab');
  }

  override async assertOnPage(): Promise<void> {
    await super.assertOnPage();
  }
}
