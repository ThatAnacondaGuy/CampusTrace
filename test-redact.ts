import fs from 'fs';
import { RedactionPipeline } from './backend/node-controller/utils/redaction';

RedactionPipeline.redact(fs.readFileSync('test.jpg'))
  .then(({ image, redacted }) => {
    fs.writeFileSync('test-redacted.jpg', image);
    console.log(redacted);
    process.exit();
  })
  .catch(err => {
    console.log("FULL ERROR LOG:");
    console.error(err);
    process.exit(1);
  });
