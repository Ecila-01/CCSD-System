const versionClause = version => version===0 ? {$or:[{decisionVersion:0},{decisionVersion:{$exists:false}}]} : {decisionVersion:version};
const validVersion = version => Number.isSafeInteger(version) && version>=0;
const conflict = () => Object.assign(Error('This case was changed by someone else. Refresh it before trying again.'),{status:409});
module.exports={versionClause,validVersion,conflict};
