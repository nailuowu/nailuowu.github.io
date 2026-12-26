export const siteConfig = {
  title: 'Naraku',
  author: 'NarakuEric',
  tagline: '慢下来，写点值得留下的东西。',
  description:
    '记录网络工程实验笔记、理论笔记与 EVE-NG Lab Exam 项目更新。',
  nav: [
    { label: '文章', href: '/', match: 'posts' },
    { label: '理论', href: '/notes/theory/', match: 'theory' },
    { label: '实验', href: '/notes/experiment/', match: 'experiment' },
    { label: 'EVE-NG Lab Exam手册', href: '/manual/', match: 'manual' },
    { label: '更新日志', href: '/changelog/', match: 'changelog' },
    { label: '关于', href: '/about/', match: 'about' },
  ] as const,
  social: [
    { label: 'GitHub', href: 'https://github.com/NarakuEric' },
  ],
  project: {
    name: 'EVE-NG Lab Exam',
    repo: 'NarakuEric/EVE-NG-Lab-Exam',
    url: 'https://github.com/NarakuEric/EVE-NG-Lab-Exam',
    releasesUrl: 'https://github.com/NarakuEric/EVE-NG-Lab-Exam/releases',
  },
  pageSize: 8,
};
