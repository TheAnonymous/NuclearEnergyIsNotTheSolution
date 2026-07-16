globalThis.SITE_CONTENT = {
  schemaVersion: 2,
  reviewedAt: "2026-07-16",
  siteUrl: "https://nuclearenergyisnotthesolution.com",
  repository: {
    url: "https://github.com/TheAnonymous/NuclearEnergyIsNotTheSolution",
    issuesUrl: "https://github.com/TheAnonymous/NuclearEnergyIsNotTheSolution/issues/new"
  },
  sources: {
    "ipcc-ar6-nuclear": {
      title: "IPCC AR6 WGIII, Chapter 6: Energy Systems",
      url: "https://www.ipcc.ch/report/ar6/wg3/chapter/chapter-6/"
    },
    "iea-new-era": {
      title: "IEA, The Path to a New Era for Nuclear Energy (2025)",
      url: "https://www.iea.org/reports/the-path-to-a-new-era-for-nuclear-energy/executive-summary"
    },
    "iea-secure-transitions": {
      title: "IEA, Nuclear Power and Secure Energy Transitions (2022)",
      url: "https://www.iea.org/reports/nuclear-power-and-secure-energy-transitions/executive-summary"
    },
    "rte-france-2022": {
      title: "RTE, French Annual Electricity Review 2022",
      url: "https://analysesetdonnees.rte-france.com/en/electricity-review-keyfindings"
    },
    "rte-france-h1-2026": {
      title: "RTE, First-Half 2026 Electricity System Review",
      url: "https://assets.rte-france.com/prod/public/2026-07/2026-07-16-bilan-semestre1.pdf"
    },
    "iaea-pris": {
      title: "IAEA PRIS, World Trend in Energy Availability Factor",
      url: "https://pris.iaea.org/pris/worldstatistics/worldtrendinenergyavailabilityfactor.aspx"
    },
    "euratom-market-2025": {
      title: "Euratom Supply Agency, Market Observatory (2025 data)",
      url: "https://euratom-supply.ec.europa.eu/activities/market-observatory_en"
    },
    "iaea-ukraine-2026": {
      title: "IAEA, Nuclear Safety, Security and Safeguards in Ukraine, GOV/2026/7",
      url: "https://www.iaea.org/sites/default/files/documents/gov2026-7.pdf"
    },
    "iaea-proliferation-resistance": {
      title: "IAEA, Technical Features to Enhance Proliferation Resistance of Nuclear Energy Systems (2010)",
      url: "https://www-pub.iaea.org/MTCD/Publications/PDF/Pub1464_web.pdf"
    },
    "iaea-safeguards": {
      title: "IAEA, Safeguards and Verification",
      url: "https://www.iaea.org/topics/safeguards-and-verification"
    },
    "iaea-disposal-roadmap": {
      title: "IAEA, Roadmap for Implementing a Geological Disposal Programme (2024)",
      url: "https://www-pub.iaea.org/MTCD/Publications/PDF/p15403-PUB2088_web.pdf"
    },
    "stuk-onkalo-2026": {
      title: "STUK, Finland’s national-report questions and answers (2026)",
      url: "https://stuk.fi/documents/150192312/154500381/Suomelle_esitetyt_kysymykset_ja_niiden_vastaukset_10_CNS.pdf"
    },
    "nrc-radioactive-waste": {
      title: "U.S. NRC, Backgrounder on Radioactive Waste",
      url: "https://www.nrc.gov/reading-rm/doc-collections/fact-sheets/radwaste"
    },
    "iaea-smr-2025": {
      title: "IAEA Expands Global Initiative to Boost Knowledge of Small Modular Reactors (4 August 2025)",
      url: "https://www.iaea.org/newscenter/news/iaea-expands-global-initiative-to-boost-knowledge-of-small-modular-reactors"
    }
  },
  cards: [
    {
      id: "cost-and-finance",
      image: {
        src: "/assets/images/editorial/cost.avif",
        fallback: "/assets/images/editorial/cost.webp",
        width: 1600,
        height: 900
      },
      sources: ["ipcc-ar6-nuclear", "iea-new-era", "iea-secure-transitions"]
    },
    {
      id: "construction-time",
      image: {
        src: "/assets/images/editorial/time.avif",
        fallback: "/assets/images/editorial/time.webp",
        width: 1600,
        height: 900
      },
      sources: ["ipcc-ar6-nuclear", "iea-new-era"]
    },
    {
      id: "fleet-outages",
      image: {
        src: "/assets/images/editorial/reliability-heat.avif",
        fallback: "/assets/images/editorial/reliability-heat.webp",
        width: 1600,
        height: 900
      },
      sources: ["rte-france-2022", "rte-france-h1-2026", "iaea-pris"]
    },
    {
      id: "supply-chain",
      image: {
        src: "/assets/images/editorial/imports.avif",
        fallback: "/assets/images/editorial/imports.webp",
        width: 1600,
        height: 900
      },
      sources: ["euratom-market-2025", "iea-new-era"]
    },
    {
      id: "war-and-security",
      image: {
        src: "/assets/images/editorial/war-security.avif",
        fallback: "/assets/images/editorial/war-security.webp",
        width: 1600,
        height: 900
      },
      sources: ["iaea-ukraine-2026", "iaea-proliferation-resistance", "iaea-safeguards"]
    },
    {
      id: "waste-disposal",
      image: {
        src: "/assets/images/editorial/waste.avif",
        fallback: "/assets/images/editorial/waste.webp",
        width: 1600,
        height: 900
      },
      sources: ["iaea-disposal-roadmap", "stuk-onkalo-2026", "nrc-radioactive-waste"]
    },
    {
      id: "smr-scale",
      image: {
        src: "/assets/images/editorial/smr.avif",
        fallback: "/assets/images/editorial/smr.webp",
        width: 1600,
        height: 900
      },
      sources: ["ipcc-ar6-nuclear", "iaea-smr-2025", "iea-new-era"]
    }
  ]
};
