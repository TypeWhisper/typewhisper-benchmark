/**
 * The results in results/ that TypeWhisper measured, by device id on the site. They show at once and
 * under this name, and never count together with submissions for the same processor.
 *
 * This list stands outside results/ on purpose: a submission may add one file there and nothing else
 * (check.mjs), so nobody can put their own result on it.
 */
export const OWN_COMPUTERS = {
  "windows-pc": { file: "windows-amd-ryzen-7-7800x3d-16t-00388f5b.json", name: "Windows PC" },
};

export const isOwn = (file) => Object.values(OWN_COMPUTERS).some((own) => own.file === file);
