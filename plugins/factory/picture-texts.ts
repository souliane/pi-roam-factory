// The texts of the pictures of a change.

export const pictureTexts = {
	picturesCount: (count: number) => (count === 1 ? "Picture" : `Pictures (${count})`),
	picturesOf: (name: string) => `What it looks like: ${name}`,
	picturesTitle: "What it looks like",
	pictureBefore: "Before",
	pictureAfter: "After",
	pictureNew: "New page",
	pictureAt: (page: string, width: number) => `${page}, ${width} px wide`,
	pictureName: (when: string, where: string) => `${when}: ${where}`,
	pictureLarge: (name: string) => `Show large: ${name}`,
	pictureOf: (index: number, count: number) => `Picture ${index} of ${count}`,
	pictureClose: "Close",
	picturePrevious: "Previous picture",
	pictureNext: "Next picture",
} as const;
