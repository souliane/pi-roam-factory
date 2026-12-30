// What a change looks like: each page before and after, side by side and small; a press shows a picture large, and from
// there one steps through all of them. A page's phone view stands before its desktop view.

import {
	Image,
	ImageViewer,
	type ImageViewerHandle,
	type ImageViewerItem,
	Stack,
	Text,
} from "@earendil-works/elanor-react";
import { ErrorLine, useMessages, useSheet } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useMemo, useState } from "react";
import type { FactoryAt } from "./factory-at.ts";
import { messages } from "./messages.ts";
import { type PictureUrls, usePictureUrls } from "./picture-urls.ts";
import styles from "./pictures.module.css";
import type { PictureId, Seen } from "./pictures.ts";

/** The sheet the viewer is open as, so that Back closes it. */
const LARGE = "large";

/** A picture's size once it is known: the page learns it as the small one loads. */
type Sizes = Readonly<Record<PictureId, { readonly width: number; readonly height: number }>>;

type Shot = { readonly picture: PictureId; readonly item: ImageViewerItem };

export function Pictures({ seen, at }: { readonly seen: readonly Seen[]; readonly at: FactoryAt }) {
	const [handle] = useState(() => ImageViewer.createHandle());
	const [sizes, setSizes] = useState<Sizes>({});
	const pages = useMemo(() => inOrder(seen), [seen]);
	const { urls, error } = usePictureUrls(at, useIds(pages));
	const shots = useShots(pages, urls, sizes);
	const small = (picture: PictureId, label: string) => (
		<Small
			handle={handle}
			index={shots.findIndex((shot) => shot.picture === picture)}
			label={label}
			onSize={(size) => setSizes((known) => ({ ...known, [picture]: size }))}
			shots={shots}
		/>
	);
	return (
		<>
			<ul className={styles.pages}>
				{pages.map((page) => (
					<Page key={page.after} page={page} small={small} />
				))}
			</ul>
			<ErrorLine text={error} />
			<Large handle={handle} />
		</>
	);
}

/** The pages in the order they were seen, each page's narrow view first. */
function inOrder(seen: readonly Seen[]): readonly Seen[] {
	const pages = [...new Set(seen.map(({ page }) => page))];
	return pages.flatMap((page) => seen.filter((each) => each.page === page).sort((a, b) => a.width - b.width));
}

/** Every picture's id; the same list while the pictures are the same. */
function useIds(pages: readonly Seen[]): readonly PictureId[] {
	const ids = pages.flatMap(({ before, after }) => (before === null ? [after] : [before, after]));
	const [known, setKnown] = useState(ids);
	const isSame = known.length === ids.length && known.every((id, index) => id === ids[index]);
	if (!isSame) setKnown(ids);
	return isSame ? known : ids;
}

/** Every picture that is there, in the order one steps through them, as the viewer takes it. */
function useShots(pages: readonly Seen[], urls: PictureUrls["urls"], sizes: Sizes): readonly Shot[] {
	const { t } = useMessages(messages);
	return pages.flatMap(({ page, width, before, after, what }) => {
		const shot = (picture: PictureId, when: string): Shot[] => {
			const src = urls.get(picture);
			if (src === undefined) return [];
			const alt = `${t("pictureName", when, t("pictureAt", page, width))}. ${what}`;
			// A guess until it is known: the viewer needs one to lay it out.
			return [{ picture, item: { src, alt, ...(sizes[picture] ?? { width, height: width }) } }];
		};
		const now = shot(after, t(before === null ? "pictureNew" : "pictureAfter"));
		return before === null ? now : [...shot(before, t("pictureBefore")), ...now];
	});
}

function Page({
	page: { page, width, what, before, after },
	small,
}: {
	readonly page: Seen;
	readonly small: (picture: PictureId, label: string) => ReactNode;
}) {
	const { t } = useMessages(messages);
	return (
		<li className={styles.page} data-factory-seen={`${page} ${width}`}>
			<Stack align="stretch" direction="row" gap="small">
				{before === null ? null : small(before, t("pictureBefore"))}
				{small(after, t(before === null ? "pictureNew" : "pictureAfter"))}
			</Stack>
			<Text className={styles.where}>{t("pictureAt", page, width)}</Text>
			{what === "" ? null : <Text className={styles.what}>{what}</Text>}
		</li>
	);
}

/** A small picture that opens large. */
function Small({
	handle,
	shots,
	index,
	label,
	onSize,
}: {
	readonly handle: ImageViewerHandle<ImageViewerItem>;
	readonly shots: readonly Shot[];
	readonly index: number;
	readonly label: string;
	readonly onSize: (size: { readonly width: number; readonly height: number }) => void;
}) {
	const { t } = useMessages(messages);
	const item = shots[index]?.item;
	if (item === undefined)
		return (
			<figure className={styles.small}>
				<div className={styles.press} />
				<figcaption className={styles.what}>{label}</figcaption>
			</figure>
		);
	return (
		<figure className={styles.small}>
			<ImageViewer.Trigger
				aria-label={t("pictureLarge", item.alt)}
				className={styles.press}
				handle={handle}
				index={index}
				pictures={shots.map((shot) => shot.item)}
			>
				<Image
					alt=""
					decoding="async"
					loading="lazy"
					onLoad={({ currentTarget: { naturalWidth: width, naturalHeight: height } }) => onSize({ width, height })}
					src={item.src}
				/>
			</ImageViewer.Trigger>
			<figcaption className={styles.what}>{label}</figcaption>
		</figure>
	);
}

function Large({ handle }: { readonly handle: ImageViewerHandle<ImageViewerItem> }) {
	const { t } = useMessages(messages);
	const sheet = useSheet();
	return (
		<ImageViewer.Root
			handle={handle}
			onOpenChange={(open) => (open ? sheet.open(LARGE) : sheet.close())}
			open={sheet.isOpen(LARGE)}
		>
			<ImageViewer.Popup label={(index, count) => t("pictureOf", index + 1, count)} zoom={{}}>
				<ImageViewer.Picture />
				<ImageViewer.Count>{(index, count) => t("pictureOf", index + 1, count)}</ImageViewer.Count>
				<ImageViewer.Close aria-label={t("pictureClose")} />
				<ImageViewer.Previous aria-label={t("picturePrevious")} />
				<ImageViewer.Next aria-label={t("pictureNext")} />
			</ImageViewer.Popup>
		</ImageViewer.Root>
	);
}
