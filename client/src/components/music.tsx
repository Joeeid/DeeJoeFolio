import { openConsentSettings, useConsent } from "@/components/consent-settings";
import { getConsent } from "@/lib/consent";
import { uiText } from "@/content/ui-ar";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { site, type Language } from "@/content/site";
import { trackIntent } from "@/lib/analytics";

function MusicSkeleton({ language = "en" }: { language?: Language }) {
	const t = uiText(language);
	return (
		<div className="music-loading" role="status">
			<span className="sr-only">{t("Loading Anghami player...")}</span>
			<div className="music-placeholder-content" aria-hidden="true">
				<Skeleton className="music-placeholder music-placeholder-cover" />
				<Skeleton className="music-placeholder music-placeholder-title" />
				<Skeleton className="music-placeholder music-placeholder-artist" />
				<Skeleton className="music-placeholder music-placeholder-timeline" />
				<div className="music-placeholder-controls">
					<Skeleton className="music-placeholder music-placeholder-control" />
					<Skeleton className="music-placeholder music-placeholder-play" />
					<Skeleton className="music-placeholder music-placeholder-control" />
				</div>
			</div>
		</div>
	);
}

export function Music({ language = "en" }: { language?: Language }) {
	const t = uiText(language);
	const allowed = useConsent()?.embeds === true;
	const section = useRef<HTMLElement>(null);
	const [attempt, setAttempt] = useState(0);
	const [status, setStatus] = useState<"idle" | "loading" | "ready" | "failed">("idle");

	useEffect(() => {
		if (!allowed) return;
		// Match the reviews section: start loading 400px before it enters view.
		const observer = "IntersectionObserver" in window
			? new IntersectionObserver((entries) => {
				if (getConsent()?.embeds && entries.some(entry => entry.isIntersecting)) {
					setStatus("loading");
					observer?.disconnect();
				}
			}, { rootMargin: "400px" })
			: null;
		if (observer && section.current) observer.observe(section.current);
		else setStatus("loading");
		return () => observer?.disconnect();
	}, [allowed]);

	useEffect(() => {
		if (!allowed || status !== "loading") return;
		const timeout = setTimeout(() => setStatus("failed"), 30000);
		return () => clearTimeout(timeout);
	}, [allowed, status, attempt]);

	function retryPlayer() {
		if (!getConsent()?.embeds) return;
		setAttempt((current) => current + 1);
		setStatus("loading");
	}
	return (
		<section ref={section} id="music" className="music-section">
			<div className="shell section music-grid">
				<div>
					<p className="eyebrow">{t("02 / PRESS PLAY")}</p>
					<h2>
						{t("A little taste")}
						<br />
						{language !== "ar" && "of "}<span>{t("my sound.")}</span>
					</h2>
					<p className="section-intro">
						{t("Arabic favourites. House grooves. Unexpected connections. Get to know the music before we make your night.")}
					</p>
					<a
						className="text-link"
						href={site.anghami}
						target="_blank"
						rel="noopener noreferrer"
						onClick={() =>
							trackIntent("music_open", "anghami_external")
						}
					>
						{t("View my Anghami profile")}{" "}
						<ArrowUpRight aria-hidden="true" />
					</a>
				</div>
				<div className="music-player">
					<div className="music-player-panel" data-status={allowed ? status : "blocked"} aria-busy={allowed && status === "loading"}>
						{!allowed && <div className="consent-placeholder"><p>{language === "ar" ? "فعّل المحتوى المضمّن لعرض مشغّل Anghami." : "Allow embedded content to display the Anghami player."}</p><button type="button" className="privacy-link" onClick={openConsentSettings}>{language === "ar" ? "إعدادات الخصوصية" : "Privacy settings"}</button></div>}
						{allowed && (status === "idle" || status === "loading") && <MusicSkeleton language={language} />}
						{allowed && status !== "idle" && (
							<iframe
								key={attempt}
								title={site.featuredMix.title + (language === "ar" ? " على Anghami" : " on Anghami")}
								src={language === "ar" ? site.featuredMix.embedUrl.replace("lang=en", "lang=ar") : site.featuredMix.embedUrl}
								width="100%"
								height="600"
								scrolling="no"
								loading="eager"
								allow="autoplay; encrypted-media; fullscreen"
								referrerPolicy="strict-origin-when-cross-origin"
								onLoad={() => setStatus("ready")}
								onError={() => setStatus("failed")}
							/>
						)}
					</div>
					{allowed && status === "failed" && (
						<p className="provider-note" role="status">
							{t("The player is taking too long to load. Try reloading it or listen directly on Anghami.")}
						</p>
					)}
					<noscript><style>{".music-player-panel { display: none; }"}</style></noscript>
					<p className="provider-note">
						{allowed && <>{t("Player not working?")}{" "}
						<button type="button" onClick={retryPlayer}>
							{t("Reload player")}
						</button>{language === "ar" ? " أو " : " or "}</>}
						<a
							href={site.featuredMix.url}
							target="_blank"
							rel="noopener noreferrer"
							onClick={() =>
								trackIntent("music_open", "anghami_mix")
							}
						>
							{t("Listen directly on Anghami.")}
						</a>
					</p>
				</div>
			</div>
		</section>
	);
}
