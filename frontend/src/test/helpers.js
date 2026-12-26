export const schemaIssues = result =>
  result.success
    ? []
    : result.error.issues.map(issue => ({ path: issue.path.join('.'), message: issue.message }));

export const hasIssue = (result, path, message) =>
  schemaIssues(result).some(issue => issue.path === path && issue.message === message);
