/**
 * .what = cast 'browser.foo ...' (or 'screen.foo ...') to 'bash "<skillsDir>/browser.foo.sh" ...'
 * .why = runs a skill straight from its file, so a test needs no rhx link
 * .note = the path is quoted, and a replacer fn (not a replacement string) keeps a `$` in it literal
 */
export const asSkillExecCmd = (input: {
  cmd: string;
  skillsDir: string;
}): string =>
  input.cmd.replace(
    /^((?:browser|screen)\.\S+)/,
    (_, skillName) => `bash "${input.skillsDir}/${skillName}.sh"`,
  );
