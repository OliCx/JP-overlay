# Get the .exe (nothing to install)
1. Create a free GitHub account and a new repository.
2. "Add file" > "Upload files": upload everything here except the .github folder, then commit.
3. "Add file" > "Create new file", name it `.github/workflows/build.yml`, paste in the contents of that file, commit.
4. Open the Actions tab, wait for the green tick, open the run and download **JPOverlay** under Artifacts.
5. Unzip and run JPOverlay.exe. Keep the whole folder together.

Then follow "First run" and "Keys" in README.md (its Setup section no longer applies).
The settings file is at resources\app\config.json.
The first launch needs internet to download the OCR model; give it a minute.
