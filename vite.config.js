import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Apply only the visual additions to the known App.jsx and its prerendered HTML.
// This keeps the original 25 dictionaries, all generator logic and state in App.jsx intact.
// Every anchor is required to match exactly once. If App.jsx changes structurally,
// the build stops with a clear message rather than silently breaking the interface.
function once(source, before, after, label) {
  const i = source.indexOf(before);
  if (i < 0 || source.indexOf(before, i + before.length) !== -1) {
    throw new Error(`[Editorial Studio] Expected exactly one anchor: ${label}. Review the visual integration before building.`);
  }
  return source.slice(0, i) + after + source.slice(i + before.length);
}
function decorateApp(source) {
  let out = source;
  const addClass = (anchor, name) => {
    const next = anchor.includes('className="fade-in"')
      ? anchor.replace('className="fade-in"', `className="fade-in ${name}"`)
      : anchor.replace('<div ', `<div className="${name}" `);
    out = once(out, anchor, next, name);
  };
  addClass("<div style={{ position: 'relative', padding: '24px 24px 0', textAlign: 'center', overflow: 'hidden' }}>", 'cs-editorial-hero');
  addClass("<div style={{ display: 'flex', justifyContent: 'flex-end', maxWidth: 900, margin: '0 auto 40px' }}>", 'cs-editorial-nav');
  const nav = `<div className="cs-editorial-nav" style={{ display: 'flex', justifyContent: 'flex-end', maxWidth: 900, margin: '0 auto 40px' }}>`;
  out = once(out, nav, nav + '<a className="cs-brand-link" href="https://plainwork.website/">Plainwork</a>', 'brand link');
  out = once(out, 'aria-label="How it works"', 'className="cs-help-trigger" aria-label="How it works"', 'original help button');
  addClass("<div className=\"fade-in\" style={{ maxWidth: 720, margin: '0 auto' }}>", 'cs-hero-copy');
  out = once(out, '{t.subtitle}\n          </p>', '{t.subtitle}\n          </p>\n          <cs-editorial-offer lang={uiLang} />', 'price and navigation');
  addClass("<div className=\"fade-in\" style={{ animationDelay: '0.15s', maxWidth: 900, margin: '48px auto 0', position: 'relative' }}>", 'cs-carousel');
  // Carousel only: remove delayed state updates, preserve original photo paths and state.
  const oldChange = `function changeHeroImage(updater) {
    setHeroImageVisible(false);
    setTimeout(() => {
      setHeroImageIndex(updater);
      setHeroImageVisible(true);
    }, 280);
  }`;
  out = once(out, oldChange, `function changeHeroImage(updater) {
    setHeroImageIndex(updater);
    setHeroImageVisible(true);
  }`, 'carousel state update');
  out = once(out, 'src={HERO_IMAGES[heroImageIndex]} alt="Team planning content strategy together"', `src={HERO_IMAGES[heroImageIndex]} alt="Team planning content strategy together"
              key={heroImageIndex}
              className="cs-carousel-photo"
              role="button" tabIndex={0} aria-label="Next photo (click image)"
              onClick={() => changeHeroImage(i => (i + 1) % HERO_IMAGES.length)}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); changeHeroImage(i => (i + 1) % HERO_IMAGES.length); } }}`, 'carousel photo click');
  out = once(out, 'aria-label="Previous photo"', 'type="button" className="cs-carousel-arrow cs-carousel-prev" aria-label="Previous photo"', 'carousel previous arrow');
  out = once(out, 'aria-label="Next photo"', 'type="button" className="cs-carousel-arrow cs-carousel-next" aria-label="Next photo"', 'carousel next arrow');
  out = once(out, 'aria-label={`Show photo ${i + 1}`}', 'type="button" className="cs-carousel-dot" aria-pressed={i === heroImageIndex} aria-label={`Show photo ${i + 1}`}', 'carousel dot controls');
  const stats = "<div className=\"fade-in\" style={{ animationDelay: '0.3s', maxWidth: 680, margin: '0 auto', padding: '8px 0 40px' }}>";
  out = once(out, stats, '<cs-editorial-week lang={uiLang} />\n        ' + stats.replace('className="fade-in"', 'className="fade-in cs-stats"'), 'editorial week and stats');
  addClass("<div className=\"fade-in\" style={{ animationDelay: '0.4s', maxWidth: 720, margin: '0 auto', padding: '32px 0 60px', borderTop: `1px solid ${LINE}` }}>", 'cs-about');
  const studio = "<div style={{ maxWidth: 900, margin: '0 auto', padding: '0 24px 100px' }}>";
  out = once(out, studio, studio.replace('<div ', '<div id="cs-studio" className="cs-studio" '), 'editor');
  addClass("<div style={{ display: 'flex', gap: 0, marginBottom: 28, borderBottom: `1px solid ${LINE}` }}>", 'cs-mode-tabs');
  const modeKey = 'key={m.value}\n              onClick={() => setMode(m.value)}';
  out = once(out, modeKey, 'key={m.value}\n              data-cs-active={mode === m.value}\n              '+ 'aria-pressed={mode === m.value}\n              onClick={() => setMode(m.value)}', 'mode active state');
  // V11: decorative framework and result styling only; no state or data changes.
  out = once(out, '<cs-editorial-week lang={uiLang} />', '<cs-editorial-week lang={uiLang} />\n        <cs-pillar-wheel lang={uiLang} heading={t.statPillars} description={t.descPillars} />', 'pillar framework');
  out = once(out, '{result && result.ideas && (\n          <div style={{ marginTop: 48 }}>', '{result && result.ideas && (\n          <div className="cs-report cs-report-week" style={{ marginTop: 48 }}>', 'weekly report');
  out = once(out, '{result && result.gap && (\n          <div style={{ marginTop: 48 }}>', '{result && result.gap && (\n          <div className="cs-report cs-report-gap" style={{ marginTop: 48 }}>', 'competitor report');
  out = once(out, '{result && result.photoIdeas && (\n          <div style={{ marginTop: 48 }}>', '{result && result.photoIdeas && (\n          <div className="cs-report cs-report-photos" style={{ marginTop: 48 }}>', 'photo report');
  out = once(out, 'className="idea-row" style={{ animationDelay: `${i * 0.06}s`, padding:', 'className="idea-row cs-report-day" data-cs-number={String(i + 1).padStart(2, "0")} style={{ animationDelay: `${i * 0.06}s`, padding:', 'day cards');
  out = once(out, 'className="idea-row" style={{ animationDelay: `${i * 0.06}s`, display:', 'className="idea-row cs-photo-card" data-cs-number={String(i + 1).padStart(2, "0")} style={{ animationDelay: `${i * 0.06}s`, display:', 'photo cards');
  out = once(out, '<p style={{ fontSize: 12, color: plat ? PLATFORM_GOLD[plat.code] : GOLD,', '<p className="cs-report-tags" style={{ fontSize: 12, color: plat ? PLATFORM_GOLD[plat.code] : GOLD,', 'hashtag styling');
  // V12: derive the chart from the existing results; do not alter generation or result state.
  const resultList = '            {result.ideas.map((it, i) => {';
  out = once(out, resultList, '            <cs-content-balance lang={uiLang} heading={t.statPillars} counts={JSON.stringify(PILLARS.map(p => result.ideas.filter(it => it.pillar === p).length))} total={result.ideas.length} />\n\n' + resultList, 'weekly content balance');
  const photoList = '            {result.photoIdeas.map((it, i) => {';
  out = once(out, photoList, '            <cs-content-balance lang={uiLang} heading={t.statPillars} counts={JSON.stringify(PILLARS.map(p => result.photoIdeas.filter(it => it.pillar === p).length))} total={result.photoIdeas.length} />\n\n' + photoList, 'photo content balance');
  const footerAnchor = "<div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, marginTop: 80, paddingTop: 32, borderTop: `1px solid ${LINE}` }}>";
  out = once(out, footerAnchor, '<cs-studio-notes lang={uiLang} />\n        ' + footerAnchor, 'studio notes before footer');
  return "import './editorial-studio.css';\nimport './editorial-studio.js';\n" + out;
}
function decorateHtml(html) {
  let out=html;
  const addClass=(anchor,name)=>{
    const next=anchor.includes('class="fade-in"')?anchor.replace('class="fade-in"',`class="fade-in ${name}"`):anchor.replace('<div ',`<div class="${name}" `);
    out=once(out,anchor,next,name+' prerender');
  };
  addClass('<div style="position: relative; padding: 24px 24px 0px; text-align: center; overflow: hidden;">','cs-editorial-hero');
  addClass('<div style="display: flex; justify-content: flex-end; max-width: 900px; margin: 0px auto 40px;">','cs-editorial-nav');
  const nav = '<div class="cs-editorial-nav" style="display: flex; justify-content: flex-end; max-width: 900px; margin: 0px auto 40px;">';
  out=once(out,nav,nav+'<a class="cs-brand-link" href="https://plainwork.website/">Plainwork</a>','brand link prerender');
  out=once(out,'aria-label="How it works"','class="cs-help-trigger" aria-label="How it works"','help prerender');
  addClass('<div class="fade-in" style="max-width: 720px; margin: 0px auto;">','cs-hero-copy');
  const lead='A week of ideas, considered per platform. For teams who plan with intention.</p>';
  out=once(out,lead,lead+'<cs-editorial-offer lang="en"></cs-editorial-offer>','offer prerender');
  addClass('<div class="fade-in" style="animation-delay: 0.15s; max-width: 900px; margin: 48px auto 0px; position: relative;">','cs-carousel');
  out=once(out,'<img alt="Team planning content strategy together" src="/images/hero-team.jpg"','<img class="cs-carousel-photo" role="button" tabindex="0" aria-label="Next photo (click image)" alt="Team planning content strategy together" src="/images/hero-team.jpg"','carousel image prerender');
  out=once(out,'<button aria-label="Previous photo"','<button type="button" class="cs-carousel-arrow cs-carousel-prev" aria-label="Previous photo"','carousel previous prerender');
  out=once(out,'<button aria-label="Next photo"','<button type="button" class="cs-carousel-arrow cs-carousel-next" aria-label="Next photo"','carousel next prerender');
  for(let i=1;i<=3;i++) out=once(out,`<button aria-label="Show photo ${i}"`,`<button type="button" class="cs-carousel-dot" aria-pressed="${i===1}" aria-label="Show photo ${i}"`,'carousel dot prerender '+i);
  const stats='<div class="fade-in" style="animation-delay: 0.3s; max-width: 680px; margin: 0px auto; padding: 8px 0px 40px;">';
  out=once(out,stats,'<cs-editorial-week lang="en"></cs-editorial-week>'+stats.replace('class="fade-in"','class="fade-in cs-stats"'),'week prerender');
  addClass('<div class="fade-in" style="animation-delay: 0.4s; max-width: 720px; margin: 0px auto; padding: 32px 0px 60px; border-top: 1px solid rgba(245, 241, 232, 0.12);">','cs-about');
  const studio='<div style="max-width: 900px; margin: 0px auto; padding: 0px 24px 100px;">';
  out=once(out,studio,studio.replace('<div ','<div id="cs-studio" class="cs-studio" '),'studio prerender');
  addClass('<div style="display: flex; gap: 0px; margin-bottom: 28px; border-bottom: 1px solid rgba(245, 241, 232, 0.12);">','cs-mode-tabs');
  out=once(out,'<div class="cs-mode-tabs" style="display: flex; gap: 0px; margin-bottom: 28px; border-bottom: 1px solid rgba(245, 241, 232, 0.12);"><button ','<div class="cs-mode-tabs" style="display: flex; gap: 0px; margin-bottom: 28px; border-bottom: 1px solid rgba(245, 241, 232, 0.12);"><button data-cs-active="true" aria-pressed="true" ','selected mode prerender');
  out=once(out,'<cs-editorial-week lang="en"></cs-editorial-week>','<cs-editorial-week lang="en"></cs-editorial-week><cs-pillar-wheel lang="en" heading="Pillars" description="Educational, Behind-the-scenes, Social proof, Promotional, and Entertaining -- automatically balanced across your week."></cs-pillar-wheel>','pillar framework prerender');
  const footerAnchor='<div style="display: flex; flex-direction: column; align-items: center; gap: 8px; margin-top: 80px; padding-top: 32px; border-top: 1px solid rgba(245, 241, 232, 0.12);">';
  out=once(out,footerAnchor,'<cs-studio-notes lang="en"></cs-studio-notes>'+footerAnchor,'studio notes prerender');
  return out.replace('</head>','<link rel="stylesheet" href="/src/editorial-studio.css" />\n</head>');
}
function editorialStudio(){
  return {
    name:'plainwork-editorial-studio',
    enforce:'pre',
    transform(code,id){
      if(!id.split('?')[0].replace(/\\/g,'/').endsWith('/src/App.jsx'))return null;
      return {code:decorateApp(code),map:null};
    },
    transformIndexHtml:{order:'pre',handler:decorateHtml}
  };
}
export default defineConfig({plugins:[editorialStudio(),react()]});
