const fs = require('fs');
const path = require('path');
const workspacePath = path.join(process.cwd(), 'projects');
const { getContains, getType } = require("../app/common/helpers");
/** The Workhorse 
 * 
 * This script loops through all project files inside the "projects" folder.
 * The content can be manipulated as json object.
 *
 * Then the files are written back.
 * 
*/

const projects = fs.readdirSync(workspacePath).filter(f => f.endsWith('.json'));
const length = projects.length;

projects.forEach(async (filename, i) => {
    console.log("Altering Project " + (i + 1) + " of " + length + " (" + filename + ")");
    const project = readProjectJson(filename);
    /* Manipulate the project file content here! */
    /* Then run 'npm run alter' */
    // ----------------------------------------------------------------------------------
    
    project.meta.name = filename.replace(/ /g, "_");

    // ----------------------------------------------------------------------------------
    await writeProjectJson(filename.replace(/ /g, "_"), project, filename);
});


console.log("Done.");

function readProjectJson(filename) {
  const raw = fs.readFileSync(path.join(workspacePath, filename), 'utf-8');
  return JSON.parse(raw);
}

async function writeProjectJson(filename, project, oldname) {
    if (fs.existsSync(path.join(workspacePath, oldname || filename))) await fs.promises.unlink(path.join(workspacePath, oldname || filename));
    fs.writeFileSync(path.join(workspacePath, filename), JSON.stringify(project, null, 2));
}