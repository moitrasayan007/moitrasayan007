import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';

const login = 'moitrasayan007';
const home = 'https://github.com/' + login;
const projects = [
  ['argoproj/argo-cd',31982,'Argo CD','Check sync windows against the current operation'],
  ['aws/aws-cdk',40275,'AWS CDK','Select a task definition revision for a staged CodeDeploy migration'],
  ['kubernetes-sigs/karpenter',3808,'Karpenter','Test the threshold for spot-to-spot consolidation'],
  ['aws/karpenter-provider-aws',10117,'Karpenter AWS','Generate the GPU instance table from provider metadata'],
  ['kubernetes-sigs/krew-index',6940,'Krew','Submit Podclue to the kubectl plugin index'],
];

const api = (...args) => JSON.parse(execFileSync('gh',['api',...args],{encoding:'utf8'}));
const fields = projects.map(([repo,num],i)=>{
  const [owner,name] = repo.split('/');
  return `r${i}:repository(owner:"${owner}",name:"${name}"){pullRequest(number:${num}){state}}`;
});
const {data} = api('graphql','-f',`query=query {
 user(login:"${login}"){contributionsCollection{contributionCalendar{
   totalContributions weeks{contributionDays{date weekday contributionLevel}}}}}
 repository(owner:"${login}",name:"kubectl-podclue"){latestRelease{tagName}}
 ${fields.join('\n')}
}`);
const merged = api('search/issues?q=author:'+login+'+is:public+is:pr+is:merged&sort=updated&per_page=3');
const release = data.repository.latestRelease?.tagName;
const calendar = data.user.contributionsCollection.contributionCalendar;
const levels = ['NONE','FIRST_QUARTILE','SECOND_QUARTILE','THIRD_QUARTILE','FOURTH_QUARTILE'];
const colors = ['#193051','#24558f','#347ed6','#48c8de','#70f3d2'];

// GitHub's signed-out profile and GraphQL can report different totals.
// Use the public total and day levels together only for a complete matching calendar.
async function publicCalendar() {
  const response = await fetch(`https://github.com/users/${login}/contributions`, {
    headers: {'Accept-Language': 'en'},
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw Error(`HTTP ${response.status}`);
  const html = await response.text();
  const heading = html.match(/<h2[^>]*id="js-contribution-activity-description"[^>]*>\s*([\d,]+)\s+contributions?\s+in\s+the\s+last\s+year\s*<\/h2>/i);
  const total = Number(heading?.[1].replaceAll(',', ''));
  const days = new Map();
  for (const [tag] of html.matchAll(/<td\b[^>]*>/g)) {
    const date = tag.match(/data-date="(\d{4}-\d{2}-\d{2})"/)?.[1];
    const level = tag.match(/data-level="([0-4])"/)?.[1];
    if (date && level !== undefined) days.set(date, Number(level));
  }
  const expected = calendar.weeks.flatMap(week => week.contributionDays);
  if (!Number.isSafeInteger(total) || expected.length !== days.size || !expected.every(d => days.has(d.date))) {
    throw Error('Public calendar is incomplete or covers different dates');
  }
  return {total, days};
}

const profile = await publicCalendar().catch(error => {
  console.warn('Using GraphQL calendar instead:', error.message);
  return null;
});
const total = profile?.total ?? calendar.totalContributions;
console.log(`Calendar source: ${profile ? 'public profile' : 'GraphQL'} (${total} contributions)`);
const cells = [];
const path = [];
calendar.weeks.forEach(({contributionDays},i)=>{
  const x=30+17*i;
  for(const d of contributionDays){
    const y=74+d.weekday*17;
    const fill=colors[profile?.days.get(d.date) ?? levels.indexOf(d.contributionLevel)] ?? colors[0];
    cells.push(`<rect x="${x}" y="${y}" width="13" height="13" rx="3" fill="${fill}"/>`);
  }
  const mid = contributionDays.find(d=>d.weekday===3);
  if(mid)path.push([x+6.5,80.5+17*(3+Math.round(2*Math.sin(i*.48)))].join(','));
});
const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="960" height="216" viewBox="0 0 960 216">
<style>@keyframes travel{to{stroke-dashoffset:-1200}}.trail{animation:travel 20s linear infinite}@media(prefers-reduced-motion:reduce){.trail{display:none}}</style>
<rect width="960" height="216" rx="15" fill="#09182e"/>
<g fill="#eef7ff" font-family="Arial, sans-serif" font-size="21">
<text x="30" y="44" font-weight="bold">${total} contributions in the past year</text>
<text x="929" y="44" text-anchor="end" fill="#70f3d2">${merged.total_count} public PRs merged overall</text></g>
${cells.join('\n')}
<polyline class="trail" points="${path.join(' ')}" stroke="#ebfffb" stroke-opacity=".82" fill="none" stroke-width="6" stroke-linejoin="round" stroke-linecap="round" stroke-dasharray="28 1172"/>
</svg>`;
// GitHub's raw image cache can reuse the same file across query strings.
// Put the version in the path so a changed map always gets a new URL.
const imageVersion = createHash('sha256').update(svg + '\n').digest('hex').slice(0, 16);
const activityUrl = `assets/activity-${imageVersion}.svg`;
const rows = projects.map(([repo,num,name,summary],i)=>{
  const state=data['r'+i].pullRequest.state.toLowerCase();
  return `| [${name} #${num}](https://github.com/${repo}/pull/${num}) | ${summary} | ${state[0].toUpperCase()+state.slice(1)} |`;
});
const recent = merged.items.map(({html_url:url})=>{
  if(!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/.test(url))throw Error('Unexpected PR URL');
  const [, , ,org,repo,,num]=url.split('/');
  return `[${org}/${repo}#${num}](${url})`;
});
const readme=`![Sayan Kumar Moitra · Platform engineering · Kubernetes, AWS and GitOps](assets/banner.svg)

I build tools for teams running Kubernetes on AWS. I’m particularly interested in how operators diagnose failing Pods, verify a fix, and keep infrastructure changes reviewable.

[Read my writing on Medium](https://medium.com/@moitrasayan007) · [Browse my pull requests](https://github.com/pulls?q=is%3Apr+author%3Amoitrasayan007+is%3Apublic)

![Kubernetes, AWS, Go, Docker, Terraform and Argo CD](assets/tools.svg)

## Projects

| Project | What you can do |
| --- | --- |
| [**Podclue**](${home}/kubectl-podclue) | Compare a Pod before and after a fix. Detect a replacement even when the name stays the same. |
| [**Agentic GitOps**](${home}/agentic-gitops-demo) | Follow an incident from a read-only EKS diagnosis to a Helm change reviewed in Git. |
| [**Pod Lens**](${home}/pod-lens) | Investigate a stuck Pod using Docker MCP and a local model. |
| [**Nitro Sandboxes on EKS**](${home}/nitro-sandbox-eks) | Compare workload isolation and confidential computing on EKS Auto Mode. |
| **Backstage templates** | Provision [EKS with AWS CDK](${home}/backstage-eks-cdk/tree/main/examples/eks-cdk-template) or [EC2 with Terraform](${home}/backstage-ec2-provisioner). |

${release && /^v[0-9.]+$/.test(release) ? `[Download Podclue ${release}](${home}/kubectl-podclue/releases/latest) · [Try the offline terminal demo](${home}/kubectl-podclue/blob/main/demo.sh)` : ''}

## Open source

| Pull request | Contribution | Status |
| --- | --- | --- |
${rows.join('\n')}

![GitHub activity over the last year and total public pull requests merged](${activityUrl})

**Recent merges** · ${recent.join(' · ')}

<sub>Updated ${new Date().toISOString().slice(0,10)} UTC · [How this profile updates](${home}/${login}/blob/main/scripts/refresh.mjs)</sub>
`;
const prior = existsSync('README.md') ? readFileSync('README.md', 'utf8').match(/assets\/activity-[a-f0-9]{16}\.svg/)?.[0] : undefined;
writeFileSync(activityUrl,svg+'\n');
writeFileSync('assets/activity.svg',svg+'\n'); // Preserve existing direct links.
writeFileSync('README.md',readme);
// Keep the previous map available to readers with a cached README.
if (prior && prior !== activityUrl) {
  for (const name of readdirSync('assets')) {
    if (!/^activity-[a-f0-9]{16}\.svg$/.test(name)) continue;
    const file = 'assets/' + name;
    if (file !== activityUrl && file !== prior) unlinkSync(file);
  }
}
